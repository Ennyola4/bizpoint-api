
export type CsvValue =
    | string
    | number
    | bigint
    | boolean
    | Date
    | null
    | undefined;

function escapeCsvValue(value: CsvValue): string {
    if (value === null || value === undefined) {
        return '""';
    }

    let text = value instanceof Date
        ? value.toISOString()
        : String(value);

    // Prevent formula injection in untrusted text values.
    // Numeric values, including negative numbers, remain numeric.
    if (
        typeof value === "string" &&
        /^[\s]*[=+\-@]/.test(text)
    ) {
        text = `'${text}`;
    }

    // Escape embedded double quotes and wrap every cell.
    return `"${text.replace(/"/g, '""')}"`;
}

export function createCsv(
    headers: string[],
    rows: CsvValue[][],
): string {
    const lines = [
        headers.map(escapeCsvValue).join(","),
        ...rows.map((row) =>
            headers
                .map((_, index) => escapeCsvValue(row[index]))
                .join(","),
        ),
    ];

    // UTF-8 BOM improves spreadsheet compatibility.
    return "\uFEFF" + lines.join("\r\n");
}
