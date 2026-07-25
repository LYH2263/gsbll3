package com.exam.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Resolves the teacher integrity-board polling interval.
 *
 * <p>Appendix IG-APP-004 / IG-4: default 20 seconds, overridable via config key
 * {@code exam.integrity.poll.sec}. IG-CFG-012: illegal (non positive integer) or
 * missing value falls back to 20.
 */
@Component
public class IntegrityProperties {

    /** Hard default (seconds) mandated by IG-APP-004 / IG-CFG-012. */
    public static final int DEFAULT_POLL_SEC = 20;

    private final int pollSec;

    /**
     * @param rawPollSec the raw configured value (already defaulted to 20 when the key is absent)
     */
    public IntegrityProperties(@Value("${exam.integrity.poll.sec:20}") int rawPollSec) {
        this.pollSec = rawPollSec > 0 ? rawPollSec : DEFAULT_POLL_SEC;
    }

    /**
     * @return the effective polling interval in seconds (always a positive integer)
     */
    public int getPollSec() {
        return pollSec;
    }
}
