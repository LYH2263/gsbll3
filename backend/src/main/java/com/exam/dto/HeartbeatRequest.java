package com.exam.dto;

/**
 * Request body for the student heartbeat endpoint.
 *
 * <p>Field set is fixed by appendix clause APP-089 to exactly
 * {@code clientTs}, {@code tabSwitchCount}, {@code unansweredCount} — do not add
 * or rename fields.
 */
public class HeartbeatRequest {
    /** Client-side epoch millis when the heartbeat was sent. */
    private Long clientTs;
    /** Current tab-switch count observed on the client. */
    private Integer tabSwitchCount;
    /** Number of questions still unanswered on the client. */
    private Integer unansweredCount;

    public Long getClientTs() { return clientTs; }
    public void setClientTs(Long clientTs) { this.clientTs = clientTs; }

    public Integer getTabSwitchCount() { return tabSwitchCount; }
    public void setTabSwitchCount(Integer tabSwitchCount) { this.tabSwitchCount = tabSwitchCount; }

    public Integer getUnansweredCount() { return unansweredCount; }
    public void setUnansweredCount(Integer unansweredCount) { this.unansweredCount = unansweredCount; }
}
