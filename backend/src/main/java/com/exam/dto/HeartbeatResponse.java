package com.exam.dto;

/**
 * Response body for the student heartbeat endpoint.
 *
 * <p>Field set is fixed by appendix clause API-042 to exactly {@code resumeToken}
 * (String) and {@code serverTs} (long epoch-millis timestamp).
 */
public class HeartbeatResponse {
    /** Opaque token used to validate resume-after-disconnect within this exam session (RESUME-009). */
    private String resumeToken;
    /** Server-side epoch millis at the moment the heartbeat was handled. */
    private Long serverTs;

    /**
     * Creates a heartbeat response.
     * @param resumeToken the resume token for this exam session
     * @param serverTs server epoch-millis timestamp
     */
    public HeartbeatResponse(String resumeToken, Long serverTs) {
        this.resumeToken = resumeToken;
        this.serverTs = serverTs;
    }

    public String getResumeToken() { return resumeToken; }
    public void setResumeToken(String resumeToken) { this.resumeToken = resumeToken; }

    public Long getServerTs() { return serverTs; }
    public void setServerTs(Long serverTs) { this.serverTs = serverTs; }
}
