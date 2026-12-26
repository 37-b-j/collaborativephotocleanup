<?php

declare(strict_types=1);

require_once __DIR__ . '/../vendor/autoload.php';

/*
 * nextcloud/ocp references a few Doctrine DBAL types in interface constants
 * (e.g. IQueryBuilder::PARAM_INT_ARRAY) but does not ship Doctrine itself.
 * Inside Nextcloud the real classes exist; for the unit tests minimal
 * stand-ins are enough, because the database is always mocked.
 */
if (!enum_exists(\Doctrine\DBAL\ParameterType::class)) {
    require __DIR__ . '/stubs/doctrine.php';
}
