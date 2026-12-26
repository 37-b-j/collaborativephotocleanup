<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Tests\Unit\Service;

use OCA\CollaborativePhotoCleanup\Service\FaceCountService;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class FaceCountServiceTest extends TestCase {
    use RecognizeDbMockTrait;

    /** U4: empty list returns [] without any database query. */
    public function testEmptyListDoesNotQueryDatabase(): void {
        $db = $this->createMock(IDBConnection::class);
        $db->expects($this->never())->method('getQueryBuilder');
        $db->expects($this->never())->method('executeQuery');

        $service = new FaceCountService($db, $this->createMock(LoggerInterface::class));

        $this->assertSame([], $service->getFaceCounts([], 'alice'));
    }

    /** U5: 1200 ids are split into exactly 3 queries (500/500/200), results merged. */
    public function testChunksOf500AndMergesResults(): void {
        $ids = range(1, 1200);
        $db = $this->createRecognizeDb([1 => 2, 500 => 1, 501 => 3, 1000 => 4, 1200 => 5]);
        $service = new FaceCountService($db, $this->createMock(LoggerInterface::class));

        $counts = $service->getFaceCounts($ids, 'alice');

        $queries = $this->executedQueries();
        $this->assertCount(3, $queries);
        $chunkSizes = [];
        $allIds = [];
        foreach ($queries as $q) {
            $this->assertSame('recognize_face_detections', $q['table']);
            $this->assertSame(['file_id'], $q['groupBy']);
            $arrays = array_values(array_filter($q['params'], fn ($p) => $p[1] === IQueryBuilder::PARAM_INT_ARRAY));
            $this->assertCount(1, $arrays);
            $chunkSizes[] = count($arrays[0][0]);
            $allIds = array_merge($allIds, $arrays[0][0]);
        }
        $this->assertSame([500, 500, 200], $chunkSizes);
        $this->assertSame($ids, $allIds);

        ksort($counts);
        $this->assertSame([1 => 2, 500 => 1, 501 => 3, 1000 => 4, 1200 => 5], $counts);
    }

    /** U6: the query filters on the given user and on file_id IN (...). */
    public function testQueryFiltersOnUser(): void {
        $db = $this->createRecognizeDb([7 => 1]);
        $service = new FaceCountService($db, $this->createMock(LoggerInterface::class));

        $this->assertSame([7 => 1], $service->getFaceCounts([7, 8], 'alice'));

        $queries = $this->executedQueries();
        $this->assertCount(1, $queries);
        $q = $queries[0];

        $userFilters = array_values(array_filter($q['eq'], fn ($e) => $e[0] === 'user_id'));
        $this->assertCount(1, $userFilters, 'query must filter on user_id');
        $placeholderIndex = (int)substr($userFilters[0][1], strlen(':dcValue')) - 1;
        $this->assertSame('alice', $q['params'][$placeholderIndex][0]);

        $this->assertCount(1, $q['in']);
        $this->assertSame('file_id', $q['in'][0][0]);
    }

    /** B: Recognize missing -> one info log, [] returned, nothing rethrown. */
    public function testMissingRecognizeTableReturnsEmptyAndLogsInfoOnce(): void {
        $db = $this->createRecognizeDb([], new \RuntimeException('Table recognize_face_detections does not exist'));
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects($this->once())->method('info');
        $logger->expects($this->never())->method('error');

        $service = new FaceCountService($db, $logger);

        $this->assertSame([], $service->getFaceCounts(range(1, 1200), 'alice'));
        $this->assertCount(1, $this->executedQueries());
    }
}
