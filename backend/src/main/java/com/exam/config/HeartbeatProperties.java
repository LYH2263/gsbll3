package com.exam.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Resolves the exam heartbeat interval from configuration.
 *
 * <p>Appendix clauses SEED-007 / HB-1: default interval is 15 seconds, overridable
 * via config key {@code exam.heartbeat.interval.sec}. Clause CFG-008: when the key
 * is missing OR the value is illegal (non positive integer), fall back to 15.
 */
@Component
public class HeartbeatProperties {

    /** Hard default (seconds) mandated by SEED-007 / CFG-008. */
    public static final int DEFAULT_INTERVAL_SEC = 15;

    private final int intervalSec;

    /**
     * @param rawIntervalSec the raw configured value (already defaulted to 15 when the key is absent)
     */
    public HeartbeatProperties(@Value("${exam.heartbeat.interval.sec:15}") int rawIntervalSec) {
        this.intervalSec = rawIntervalSec > 0 ? rawIntervalSec : DEFAULT_INTERVAL_SEC;
    }

    /**
     * @return the effective heartbeat interval in seconds (always a positive integer)
     */
    public int getIntervalSec() {
        return intervalSec;
    }
}
