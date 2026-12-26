<?php

declare(strict_types=1);

namespace OCA\CollaborativePhotoCleanup\Tests\Unit\Service;

use OCA\CollaborativePhotoCleanup\Service\PhashCalculator;
use PHPUnit\Framework\TestCase;

/** U7 (part 1): hammingDistance. */
class PhashCalculatorTest extends TestCase {
    public function testIdenticalHashesHaveDistanceZero(): void {
        $hash = str_repeat('a5', 32);
        $this->assertSame(0, PhashCalculator::hammingDistance($hash, $hash));
    }

    public function testOneBitDifferenceHasDistanceOne(): void {
        $a = str_repeat('0', 64);
        $b = str_repeat('0', 63) . '1';
        $this->assertSame(1, PhashCalculator::hammingDistance($a, $b));
    }

    public function testEmptyHashReturnsPhpIntMax(): void {
        $hash = str_repeat('0', 64);
        $this->assertSame(PHP_INT_MAX, PhashCalculator::hammingDistance('', $hash));
        $this->assertSame(PHP_INT_MAX, PhashCalculator::hammingDistance($hash, ''));
    }
}
