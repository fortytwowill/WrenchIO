package com.grash.service;

import com.grash.dto.license.LicenseEntitlement;
import com.grash.dto.license.LicensingState;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Arrays;
import java.util.stream.Collectors;

/**
 * Modified in the fortytwowill fork (2026-12-21): there are no license keys. Every feature of this
 * AGPL-3.0 code is available to whoever runs it, and nothing is sent to a licensing server.
 * The methods keep their upstream signatures so that callers merge cleanly with upstream.
 */
@Service
public class LicenseService {

    public LicensingState getLicensingState() {
        return LicensingState.builder()
                .hasLicense(true)
                .valid(true)
                .planName("Self-hosted")
                .entitlements(Arrays.stream(LicenseEntitlement.values()).map(Enum::name).collect(Collectors.toSet()))
                .usersCount(Integer.MAX_VALUE)
                .build();
    }

    public boolean isSSOEnabled() {
        return true;
    }

    public boolean hasEntitlement(LicenseEntitlement entitlement) {
        return true;
    }

    public boolean hasProfessionalOrBusinessLicense(Instant now) {
        return true;
    }
}
