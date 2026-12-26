<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Tests\Unit\Service;

use OCP\DB\IResult;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IFunctionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\QueryBuilder\IQueryFunction;
use OCP\IDBConnection;

/**
 * Builds an IDBConnection mock whose query builders answer the Recognize
 * face count query. Only OCP interfaces are mocked.
 */
trait RecognizeDbMockTrait {
    /** @var list<array{table: ?string, params: list<array{0: mixed, 1: mixed}>, eq: list<array>, in: list<array>, groupBy: list<mixed>}> */
    protected array $queries = [];

    /**
     * @param array<int,int> $faces  file id => face count (for the requested user)
     * @param \Throwable|null $error thrown by executeQuery() if set
     */
    protected function createRecognizeDb(array $faces = [], ?\Throwable $error = null): IDBConnection {
        $db = $this->createMock(IDBConnection::class);
        $db->method('getQueryBuilder')->willReturnCallback(
            fn () => $this->createRecognizeQueryBuilder($faces, $error)
        );
        return $db;
    }

    private function createRecognizeQueryBuilder(array $faces, ?\Throwable $error): IQueryBuilder {
        $index = count($this->queries);
        $this->queries[$index] = ['table' => null, 'params' => [], 'eq' => [], 'in' => [], 'groupBy' => [], 'executed' => false];
        $q = &$this->queries[$index];

        $qb = $this->createMock(IQueryBuilder::class);
        foreach (['select', 'selectAlias', 'where', 'andWhere'] as $method) {
            $qb->method($method)->willReturnSelf();
        }
        $qb->method('from')->willReturnCallback(function ($table) use ($qb, &$q) {
            $q['table'] = $table;
            return $qb;
        });
        $qb->method('groupBy')->willReturnCallback(function (...$cols) use ($qb, &$q) {
            $q['groupBy'] = $cols;
            return $qb;
        });
        $qb->method('createNamedParameter')->willReturnCallback(function ($value, $type = IQueryBuilder::PARAM_STR) use (&$q) {
            $q['params'][] = [$value, $type];
            return ':dcValue' . count($q['params']);
        });

        $function = $this->createMock(IQueryFunction::class);
        $func = $this->createMock(IFunctionBuilder::class);
        $func->method('count')->willReturn($function);
        $qb->method('func')->willReturn($func);

        $expr = $this->createMock(IExpressionBuilder::class);
        $expr->method('eq')->willReturnCallback(function ($x, $y) use (&$q) {
            $q['eq'][] = [$x, $y];
            return "$x = $y";
        });
        $expr->method('in')->willReturnCallback(function ($x, $y) use (&$q) {
            $q['in'][] = [$x, $y];
            return "$x IN ($y)";
        });
        $qb->method('expr')->willReturn($expr);

        $qb->method('executeQuery')->willReturnCallback(function () use ($faces, $error, &$q) {
            $q['executed'] = true;
            if ($error !== null) {
                throw $error;
            }
            $ids = [];
            foreach ($q['params'] as [$value, $type]) {
                if ($type === IQueryBuilder::PARAM_INT_ARRAY) {
                    $ids = $value;
                }
            }
            $rows = [];
            foreach ($ids as $id) {
                if (isset($faces[$id])) {
                    $rows[] = ['file_id' => (string)$id, 'faces' => (string)$faces[$id]];
                }
            }
            $result = $this->createMock(IResult::class);
            $result->method('fetch')->willReturnOnConsecutiveCalls(...[...$rows, false]);
            $result->expects($this->once())->method('closeCursor')->willReturn(true);
            return $result;
        });

        return $qb;
    }

    protected function executedQueries(): array {
        return array_values(array_filter($this->queries, fn ($q) => $q['executed']));
    }
}
