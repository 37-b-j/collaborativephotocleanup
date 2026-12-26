<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use Psr\Log\LoggerInterface;

/**
 * Counts the faces detected by the Recognize app per file.
 *
 * Every detected face is counted, whether or not it has been assigned a
 * name or a cluster. Recognize stores one row per face AND user, so the
 * count is always restricted to a single user.
 */
class FaceCountService {
    private const CHUNK_SIZE = 500;
    private const TABLE = 'recognize_face_detections';

    public function __construct(
        private IDBConnection $db,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @param int[] $fileIds
     * @return array<int,int> file id => number of detected faces (files without faces are omitted)
     */
    public function getFaceCounts(array $fileIds, string $userId): array {
        $fileIds = array_values(array_unique(array_map('intval', $fileIds)));
        if ($fileIds === []) {
            return [];
        }

        $counts = [];
        try {
            foreach (array_chunk($fileIds, self::CHUNK_SIZE) as $chunk) {
                $qb = $this->db->getQueryBuilder();
                $qb->select('file_id')
                    ->selectAlias($qb->func()->count('id'), 'faces')
                    ->from(self::TABLE)
                    ->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
                    ->andWhere($qb->expr()->in('file_id', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
                    ->groupBy('file_id');

                $result = $qb->executeQuery();
                try {
                    while (($row = $result->fetch()) !== false) {
                        $counts[(int)$row['file_id']] = (int)$row['faces'];
                    }
                } finally {
                    $result->closeCursor();
                }
            }
        } catch (\Throwable $e) {
            $this->logger->info('Recognize face detections unavailable, face counts default to 0: ' . $e->getMessage(), ['exception' => $e]);
            return [];
        }

        return $counts;
    }
}
