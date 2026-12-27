<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use Psr\Log\LoggerInterface;

/**
 * Reads the faces detected by the Recognize app per file.
 *
 * Every detected face is returned, whether or not it has been assigned a
 * name or a cluster. Recognize stores one row per face AND user, so the
 * query is always restricted to a single user.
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
     * Face boxes per file, relative to the image size (0..1).
     * x/y is the top left corner. Rounded to 4 decimals, sorted by x, then y.
     *
     * @param int[] $fileIds
     * @return array<int, list<array{0:float,1:float,2:float,3:float}>> file id => [x, y, width, height] boxes (files without faces are omitted)
     */
    public function getFaceBoxes(array $fileIds, string $userId): array {
        $fileIds = array_values(array_unique(array_map('intval', $fileIds)));
        if ($fileIds === []) {
            return [];
        }

        $boxes = [];
        try {
            foreach (array_chunk($fileIds, self::CHUNK_SIZE) as $chunk) {
                $qb = $this->db->getQueryBuilder();
                $qb->select('file_id', 'x', 'y', 'width', 'height')
                    ->from(self::TABLE)
                    ->where($qb->expr()->eq('user_id', $qb->createNamedParameter($userId)))
                    ->andWhere($qb->expr()->in('file_id', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));

                $result = $qb->executeQuery();
                try {
                    while (($row = $result->fetch()) !== false) {
                        $boxes[(int)$row['file_id']][] = [
                            round((float)$row['x'], 4),
                            round((float)$row['y'], 4),
                            round((float)$row['width'], 4),
                            round((float)$row['height'], 4),
                        ];
                    }
                } finally {
                    $result->closeCursor();
                }
            }
        } catch (\Throwable $e) {
            $this->logger->info('Recognize face detections unavailable, no face boxes: ' . $e->getMessage(), ['exception' => $e]);
            return [];
        }

        foreach ($boxes as &$list) {
            usort($list, fn (array $a, array $b) => [$a[0], $a[1]] <=> [$b[0], $b[1]]);
        }
        unset($list);

        return $boxes;
    }
}
