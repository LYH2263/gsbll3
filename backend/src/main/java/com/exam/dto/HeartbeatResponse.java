package com.exam.dto;

import lombok.Data;

/**
 * Response payload returned by the student heartbeat endpoint.
 * Field names and types are fixed by the API contract.
 */
@Data
public class HeartbeatResponse {
    /** Opaque token used to validate subsequent resume attempts within the grace window. */
    private String resumeToken;
    /** Server-side Unix timestamp in milliseconds when the heartbeat was acknowledged. */
    private Long serverTs;
}
