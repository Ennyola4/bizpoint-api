
import type { ReportDateQueryInput } from "./reports.validator.js";

// ==========================================
// BUSINESS TIMEZONE HELPERS
// ==========================================

function getDateParts(date: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);

    const values = Object.fromEntries(
        parts.map((part) => [part.type, part.value]),
    );

    return {
        year: Number(values.year),
        month: Number(values.month),
        day: Number(values.day),
    };
}

function getUtcOffset(date: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const values = Object.fromEntries(
        parts.map((part) => [part.type, part.value]),
    );

    const localAsUtc = Date.UTC(
        Number(values.year),
        Number(values.month) - 1,
        Number(values.day),
        Number(values.hour),
        Number(values.minute),
        Number(values.second),
    );

    return localAsUtc - date.getTime();
}

function localMidnightToUtc(
    year: number,
    month: number,
    day: number,
    timeZone: string,
): Date {
    const targetUtc = Date.UTC(year, month - 1, day);
    let result = targetUtc;

    for (let i = 0; i < 3; i++) {
        const offset = getUtcOffset(
            new Date(result),
            timeZone,
        );

        const adjusted = targetUtc - offset;

        if (adjusted === result) {
            break;
        }

        result = adjusted;
    }

    return new Date(result);
}

// ==========================================
// REPORT DATE RANGE
// ==========================================

export function getReportDateRange(
    timeZone: string,
    query: ReportDateQueryInput,
    now = new Date(),
) {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
    } catch {
        throw new Error("The business timezone is invalid");
    }

    const current = getDateParts(now, timeZone);

    const start = query.startDate
        ? new Date(query.startDate)
        : localMidnightToUtc(
            current.year,
            current.month,
            1,
            timeZone,
        );

    const end = query.endDate
        ? new Date(query.endDate)
        : now;

    return {
        start,
        end,
        timeZone,
    };
}

// ==========================================
// BUSINESS-LOCAL DATE LABEL
// ==========================================

export function getBusinessDateLabel(
    date: Date,
    timeZone: string,
): string {
    const parts = getDateParts(date, timeZone);

    return [
        parts.year,
        String(parts.month).padStart(2, "0"),
        String(parts.day).padStart(2, "0"),
    ].join("-");
}


// ==========================================
// DASHBOARD DATE RANGES
// ==========================================

export type DashboardPeriod = 1 | 7 | 30;

export function getDashboardDateRanges(
    timeZone: string,
    period: DashboardPeriod,
    now = new Date(),
) {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone });
    } catch {
        throw new Error("The business timezone is invalid");
    }

    const current = getDateParts(now, timeZone);

    function getLocalMidnightDaysAgo(daysAgo: number): Date {
        const shifted = new Date(
            Date.UTC(
                current.year,
                current.month - 1,
                current.day - daysAgo,
            ),
        );

        return localMidnightToUtc(
            shifted.getUTCFullYear(),
            shifted.getUTCMonth() + 1,
            shifted.getUTCDate(),
            timeZone,
        );
    }

    const todayStart = getLocalMidnightDaysAgo(0);

    const periodStart = period === 1
        ? todayStart
        : period === 7
            ? getLocalMidnightDaysAgo(6)
            : localMidnightToUtc(
                current.year,
                current.month,
                1,
                timeZone,
            );

    return {
        periodStart,
        periodEnd: now,
        todayStart,
        chartStart: getLocalMidnightDaysAgo(11),
        chartEnd: now,
        timeZone,
    };
}
