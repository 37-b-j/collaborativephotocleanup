<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Tests\Unit\Cron;

use OCA\CollaborativePhotoCleanup\Cron\PhashComputeJob;
use OCA\CollaborativePhotoCleanup\Service\PhashCalculator;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/**
 * PhashComputeJob and PhashCalculator are real; only OCP interfaces are
 * mocked. The query builder mock records every call of the scan query.
 */
class PhashComputeJobTest extends TestCase {
    /** @var array{tables: list<array>, joins: list<array>, params: list<array{0: mixed, 1: mixed}>, in: list<array>, like: list<array>, notLike: list<array>, isNull: list<mixed>, limit: ?int} */
    private array $q = ['tables' => [], 'joins' => [], 'params' => [], 'in' => [], 'like' => [], 'notLike' => [], 'isNull' => [], 'limit' => null];

    private function createScanDb(array $rows): IDBConnection {
        $q = &$this->q;
        $qb = $this->createMock(IQueryBuilder::class);
        foreach (['select', 'where', 'andWhere'] as $method) {
            $qb->method($method)->willReturnSelf();
        }
        $qb->method('from')->willReturnCallback(function ($table, $alias = null) use ($qb, &$q) {
            $q['tables'][] = [$table, $alias];
            return $qb;
        });
        $qb->method('leftJoin')->willReturnCallback(function ($from, $join, $alias, $cond = null) use ($qb, &$q) {
            $q['joins'][] = [$from, $join, $alias];
            return $qb;
        });
        $qb->method('setMaxResults')->willReturnCallback(function ($max) use ($qb, &$q) {
            $q['limit'] = $max;
            return $qb;
        });
        $qb->method('createNamedParameter')->willReturnCallback(function ($value, $type = IQueryBuilder::PARAM_STR) use (&$q) {
            $q['params'][] = [$value, $type];
            return ':dcValue' . count($q['params']);
        });

        $paramValue = function (string $placeholder) use (&$q) {
            $i = (int)substr($placeholder, strlen(':dcValue')) - 1;
            return $q['params'][$i] ?? null;
        };

        $expr = $this->createMock(IExpressionBuilder::class);
        $expr->method('eq')->willReturnCallback(fn ($x, $y) => "$x = $y");
        $expr->method('neq')->willReturnCallback(fn ($x, $y) => "$x <> $y");
        $expr->method('in')->willReturnCallback(function ($x, $y) use (&$q, $paramValue) {
            $q['in'][] = [$x, $paramValue($y)];
            return "$x IN ($y)";
        });
        $expr->method('like')->willReturnCallback(function ($x, $y) use (&$q, $paramValue) {
            $q['like'][] = [$x, $paramValue($y)[0]];
            return "$x LIKE $y";
        });
        $expr->method('notLike')->willReturnCallback(function ($x, $y) use (&$q, $paramValue) {
            $q['notLike'][] = [$x, $paramValue($y)[0]];
            return "$x NOT LIKE $y";
        });
        $expr->method('isNull')->willReturnCallback(function ($x) use (&$q) {
            $q['isNull'][] = $x;
            return "$x IS NULL";
        });
        $expr->method('andX')->willReturn($this->createMock(ICompositeExpression::class));
        $expr->method('orX')->willReturn($this->createMock(ICompositeExpression::class));
        $qb->method('expr')->willReturn($expr);

        $result = $this->createMock(IResult::class);
        $result->method('fetch')->willReturnOnConsecutiveCalls(...[...$rows, false]);
        $result->expects($this->once())->method('closeCursor')->willReturn(true);
        $qb->expects($this->once())->method('executeQuery')->willReturn($result);

        $db = $this->createMock(IDBConnection::class);
        $db->method('getQueryBuilder')->willReturn($qb);
        $db->method('escapeLikeParameter')->willReturnCallback(fn (string $p) => addcslashes($p, '\\_%'));
        // No raw SQL any more.
        $db->expects($this->never())->method('executeQuery');
        $db->expects($this->never())->method('executeStatement');
        return $db;
    }

    /** T4: scan query uses loader mimetype ids, path filters and no raw SQL. */
    public function testScanQueryOnlyTakesUserPhotos(): void {
        $db = $this->createScanDb([
            ['fileid' => '11', 'path' => 'files/Photos/a.jpg'],
            ['fileid' => '12', 'path' => '__groupfolders/3/b.png'],
        ]);

        $loader = $this->createMock(IMimeTypeLoader::class);
        $loader->expects($this->exactly(3))->method('getId')->willReturnMap([
            ['image/jpeg', 101],
            ['image/png', 102],
            ['image/webp', 103],
        ]);

        $logger = $this->createMock(LoggerInterface::class);
        $rootFolder = $this->createMock(IRootFolder::class);
        $job = new PhashComputeJob(
            $this->createMock(ITimeFactory::class),
            new PhashCalculator($rootFolder, $logger),
            $rootFolder,
            $db,
            $logger,
            $loader
        );

        $method = new \ReflectionMethod(PhashComputeJob::class, 'findUnhashedImagesGlobally');
        $files = $method->invoke($job, 500);

        $this->assertSame([
            ['fileId' => 11, 'folderPath' => 'files/Photos'],
            ['fileId' => 12, 'folderPath' => '__groupfolders/3'],
        ], $files);

        // Table names without oc_ prefix, LEFT JOIN on the hash table.
        $this->assertSame([['filecache', 'fc']], $this->q['tables']);
        $this->assertSame([['fc', 'photocleanup_clusters', 'pcc']], $this->q['joins']);
        $this->assertSame(['pcc.file_id'], $this->q['isNull']);
        $this->assertSame(500, $this->q['limit']);

        // Mimetype ids come from the loader.
        $this->assertSame([['fc.mimetype', [[101, 102, 103], IQueryBuilder::PARAM_INT_ARRAY]]], $this->q['in']);

        // Path filters with escaped underscores.
        $this->assertSame([
            ['fc.path', 'files/%'],
            ['fc.path', '\\_\\_groupfolders/%'],
        ], $this->q['like']);
        $this->assertSame([
            ['fc.path', '\\_\\_groupfolders/trash/%'],
            ['fc.path', '\\_\\_groupfolders/versions/%'],
        ], $this->q['notLike']);

        // Only parameters with the expected hash conditions besides the filters.
        $values = array_column($this->q['params'], 0);
        $this->assertContains('', $values);
        $this->assertContains('0', $values);
    }
}
