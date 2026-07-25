package com.exam.controller;

import com.exam.entity.SystemConfig;
import com.exam.service.SystemConfigService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/config")
public class SystemConfigController {

    private final SystemConfigService systemConfigService;
    private final com.exam.config.HeartbeatProperties heartbeatProperties;
    private final com.exam.config.IntegrityProperties integrityProperties;

    public SystemConfigController(SystemConfigService systemConfigService, com.exam.config.HeartbeatProperties heartbeatProperties, com.exam.config.IntegrityProperties integrityProperties) {
        this.systemConfigService = systemConfigService;
        this.heartbeatProperties = heartbeatProperties;
        this.integrityProperties = integrityProperties;
    }

    @GetMapping
    public ResponseEntity<SystemConfig> getConfig() {
        SystemConfig config = systemConfigService.getConfig();
        // Read-only expose the effective heartbeat interval so students can schedule heartbeats (SEED-007)
        config.setHeartbeatIntervalSec(heartbeatProperties.getIntervalSec());
        // Read-only expose the effective integrity poll interval for the teacher board (IG-APP-004)
        config.setIntegrityPollSec(integrityProperties.getPollSec());
        return ResponseEntity.ok(config);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<SystemConfig> updateConfig(@RequestBody SystemConfig config) {
        return ResponseEntity.ok(systemConfigService.updateConfig(config));
    }
}
