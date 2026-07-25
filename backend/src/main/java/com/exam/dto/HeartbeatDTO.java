package com.exam.dto;

import lombok.Data;

/**
 * Request payload for the student heartbeat endpoint.
 * Field names are fixed by the API contract and must not be renamed.
 */
@Data
public class HeartbeatDTO {
    /** Client-side Unix timestamp in milliseconds when the heartbeat was issued. */
    private Long clientTs;
    /** Current tab-switch count as observed by the client. */
    private Integer tabSwitchCount;
    /** Number of questions that the student has not yet answered. */
    private Integer unansweredCount;
}
