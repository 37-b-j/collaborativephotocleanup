<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Tests\Unit\Service;

use OCA\CollaborativePhotoCleanup\Service\ClusterService;
use OCA\CollaborativePhotoCleanup\Service\FaceCountService;
use OCA\CollaborativePhotoCleanup\Service\PhashCalculator;
use OCP\DB\IResult;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUser;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/**
 * ClusterService, FaceCountService and PhashCalculator are real; only OCP
 * interfaces are mocked. The pHashes come from the cache mock
 * (photocleanup_clusters), face counts from the Recognize query mock.
 */
class ClusterServiceTest extends TestCase {
    use RecognizeDbMockTrait;

    private const HASH = 'ffff0000ffff0000ffff0000ffff0000ffff0000ffff0000ffff0000ffff0000';

    /**
     * @param list<array{id:int, size:int, hash:string}> $images
     * @param array<int,int> $faces
     */
    private function runFindClusters(array $images, array $faces = [], ?\Throwable $recognizeError = null, int $threshold = 25): array {
        $nodes = [];
        $cacheRows = [];
        foreach ($images as $img) {
            $file = $this->createMock(File::class);
            $file->method('getId')->willReturn($img['id']);
            $file->method('getSize')->willReturn($img['size']);
            $file->method('getName')->willReturn('img' . $img['id'] . '.jpg');
            $file->method('getPath')->willReturn('/alice/files/Photos/img' . $img['id'] . '.jpg');
            $file->method('getMimeType')->willReturn('image/jpeg');
            $file->expects($this->never())->method('getContent');
            $nodes[] = $file;
            $cacheRows[] = ['file_id' => (string)$img['id'], 'phash' => $img['hash']];
        }

        $folder = $this->createMock(Folder::class);
        $folder->method('getDirectoryListing')->willReturn($nodes);

        // Cache mock: getCachedPHashes() reads phash rows via executeQuery().
        $cacheResult = $this->createMock(IResult::class);
        $cacheResult->method('fetch')->willReturnOnConsecutiveCalls(...[...$cacheRows, false]);
        $clusterDb = $this->createMock(IDBConnection::class);
        $clusterDb->method('executeQuery')->willReturn($cacheResult);
        $clusterDb->expects($this->never())->method('getQueryBuilder');

        $user = $this->createMock(IUser::class);
        $user->method('getUID')->willReturn('alice');
        $userSession = $this->createMock(IUserSession::class);
        $userSession->method('getUser')->willReturn($user);

        $logger = $this->createMock(LoggerInterface::class);
        $rootFolder = $this->createMock(IRootFolder::class);

        $service = new ClusterService(
            $rootFolder,
            $userSession,
            $clusterDb,
            new PhashCalculator($rootFolder, $logger),
            new FaceCountService($this->createRecognizeDb(self::boxesFromCounts($faces), $recognizeError), $logger),
            $logger
        );

        return $service->findClusters($folder, $threshold);
    }

    /**
     * Turns file id => face count into Recognize rows for alice:
     * face n of a file sits at x = 0.1 * n, y = 0.2, size 0.05 x 0.1.
     *
     * @param array<int,int> $counts
     */
    private static function boxesFromCounts(array $counts): array {
        $rows = [];
        foreach ($counts as $fileId => $count) {
            for ($n = 0; $n < $count; $n++) {
                $rows[] = [$fileId, 0.1 * $n, 0.2, 0.05, 0.1];
            }
        }
        return $rows;
    }

    private function assertRecognizeQueriedOnceForAlice(array $expectedIds): void {
        $queries = $this->executedQueries();
        $this->assertCount(1, $queries, 'face boxes must be fetched exactly once');
        $params = array_column($queries[0]['params'], 0);
        $this->assertContains('alice', $params);
        $this->assertContains($expectedIds, $params);
    }

    /** U1: more faces wins over size. */
    public function testPhotoWithMostFacesIsFavorite(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],   // A: small, 2 faces
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],  // B: large, 0 faces
            ],
            [1 => 2]
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame(1, $cluster['favorite']['fileId']);
        $this->assertSame([2, 0], array_column($cluster['images'], 'faces'));
        $this->assertSame([1, 2], array_column($cluster['images'], 'fileId'));
        $this->assertSame(2, $cluster['totalFaces']);
        $this->assertRecognizeQueriedOnceForAlice([1, 2]);
    }

    /** U2: equal face count -> larger image is favorite. */
    public function testTieIsBrokenBySize(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],
            ],
            [1 => 1, 2 => 1]
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame(2, $cluster['favorite']['fileId']);
        $this->assertSame([1, 1], array_column($cluster['images'], 'faces'));
        $this->assertSame(2, $cluster['totalFaces']);
    }

    /** U3: Recognize query throws -> clusters still built, faces 0, largest is favorite. */
    public function testRecognizeFailureStillBuildsClusters(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],
                ['id' => 3, 'size' => 500, 'hash' => self::HASH],
            ],
            [1 => 5],
            new \RuntimeException('no such table: recognize_face_detections')
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame(2, $cluster['favorite']['fileId']);
        $this->assertSame([0, 0, 0], array_column($cluster['images'], 'faces'));
        $this->assertSame([[], [], []], array_column($cluster['images'], 'faceBoxes'));
        $this->assertSame(0, $cluster['totalFaces']);
    }

    /** A2: every image carries its face boxes, faces equals the number of boxes. */
    public function testFacesEqualsNumberOfFaceBoxes(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],
                ['id' => 3, 'size' => 500, 'hash' => self::HASH],
            ],
            [1 => 3, 3 => 1]
        );

        $cluster = $result['clusters'][0];
        $this->assertSame([1, 3, 2], array_column($cluster['images'], 'fileId'));
        foreach ($cluster['images'] as $image) {
            $this->assertArrayHasKey('faceBoxes', $image);
            $this->assertSame(count($image['faceBoxes']), $image['faces']);
        }
        $this->assertSame([[0.0, 0.2, 0.05, 0.1], [0.1, 0.2, 0.05, 0.1], [0.2, 0.2, 0.05, 0.1]], $cluster['images'][0]['faceBoxes']);
        $this->assertSame($cluster['images'][0], $cluster['favorite']);
        $this->assertSame(4, $cluster['totalFaces']);
    }

    /** T1: 2/2/1 faces -> both photos with 2 faces are favorites, largest first. */
    public function testTiedFaceCountsGiveSeveralFavorites(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],   // 2 faces, small
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],  // 1 face, large
                ['id' => 3, 'size' => 500, 'hash' => self::HASH],   // 2 faces, larger
            ],
            [1 => 2, 2 => 1, 3 => 2]
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame([3, 1, 2], array_column($cluster['images'], 'fileId'));
        $this->assertSame(3, $cluster['favorite']['fileId']);
        $this->assertSame([3, 1], $cluster['favorites']);
        $this->assertContains($cluster['favorite']['fileId'], $cluster['favorites']);
    }

    /** T2: no faces at all -> only the largest photo is a favorite. */
    public function testNoFacesGivesOnlyLargestAsFavorite(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],
                ['id' => 3, 'size' => 500, 'hash' => self::HASH],
            ]
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame(2, $cluster['favorite']['fileId']);
        $this->assertSame([2], $cluster['favorites']);
    }

    /** T3: Recognize query throws -> like T2, only the largest photo is a favorite. */
    public function testRecognizeFailureGivesOnlyLargestAsFavorite(): void {
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => self::HASH],
                ['id' => 2, 'size' => 9000, 'hash' => self::HASH],
                ['id' => 3, 'size' => 500, 'hash' => self::HASH],
            ],
            [1 => 3, 3 => 3],
            new \RuntimeException('no such table: recognize_face_detections')
        );

        $this->assertCount(1, $result['clusters']);
        $cluster = $result['clusters'][0];
        $this->assertSame(2, $cluster['favorite']['fileId']);
        $this->assertSame([2], $cluster['favorites']);
    }

    /** U7 (part 2): distance > threshold -> no cluster; distance <= threshold -> cluster. */
    public function testImagesBeyondThresholdDoNotCluster(): void {
        $a = str_repeat('0', 64);
        $b = str_repeat('0', 62) . '03'; // 2 bits differ
        $this->assertSame(2, PhashCalculator::hammingDistance($a, $b));

        $images = [
            ['id' => 1, 'size' => 100, 'hash' => $a],
            ['id' => 2, 'size' => 200, 'hash' => $b],
        ];

        $apart = $this->runFindClusters($images, [], null, 1);
        $this->assertSame([], $apart['clusters']);

        $this->queries = [];
        $together = $this->runFindClusters($images, [], null, 2);
        $this->assertCount(1, $together['clusters']);
    }

    /** 1.2.0: every image carries its pHash (64 hex chars = 256 bits) for the series ranking. */
    public function testImagesCarryTheirPhash(): void {
        $a = str_repeat('0', 64);
        $b = str_repeat('0', 62) . '03';
        $result = $this->runFindClusters(
            [
                ['id' => 1, 'size' => 100, 'hash' => $a],
                ['id' => 2, 'size' => 200, 'hash' => $b],
            ],
            [],
            null,
            2
        );

        $cluster = $result['clusters'][0];
        $this->assertSame([2, 1], array_column($cluster['images'], 'fileId'));
        $this->assertSame([$b, $a], array_column($cluster['images'], 'phash'));
        foreach ($cluster['images'] as $image) {
            $this->assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $image['phash']);
        }
    }
}
