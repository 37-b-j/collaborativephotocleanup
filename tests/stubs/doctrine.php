<?php

declare(strict_types=1);

// Minimal stand-ins for the Doctrine DBAL 4 types referenced by nextcloud/ocp.
// Only loaded by tests/bootstrap.php when Doctrine is not installed.

namespace Doctrine\DBAL;

enum ParameterType {
    case NULL;
    case INTEGER;
    case STRING;
    case LARGE_OBJECT;
    case BOOLEAN;
    case BINARY;
    case ASCII;
}

enum ArrayParameterType {
    case INTEGER;
    case STRING;
    case ASCII;
    case BINARY;
}

namespace Doctrine\DBAL\Types;

final class Types {
    public const BOOLEAN = 'boolean';
    public const DATE_MUTABLE = 'date';
    public const DATE_IMMUTABLE = 'date_immutable';
    public const DATETIME_MUTABLE = 'datetime';
    public const DATETIME_IMMUTABLE = 'datetime_immutable';
    public const DATETIMETZ_MUTABLE = 'datetimetz';
    public const DATETIMETZ_IMMUTABLE = 'datetimetz_immutable';
    public const TIME_MUTABLE = 'time';
    public const TIME_IMMUTABLE = 'time_immutable';
}

namespace Doctrine\DBAL\Query\Expression;

class ExpressionBuilder {
    public const EQ = '=';
    public const NEQ = '<>';
    public const LT = '<';
    public const LTE = '<=';
    public const GT = '>';
    public const GTE = '>=';
}
