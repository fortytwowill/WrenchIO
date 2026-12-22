package com.grash.service;

import com.grash.dto.license.LicenseEntitlement;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertTrue;

/** This fork has no license keys: nothing may be locked. */
class LicenseServiceTest {

    private final LicenseService service = new LicenseService();

    @Test
    void everyFeatureIsAvailableWithoutAKey() {
        for (LicenseEntitlement entitlement : LicenseEntitlement.values()) {
            assertTrue(service.hasEntitlement(entitlement), entitlement.name());
            assertTrue(service.getLicensingState().getEntitlements().contains(entitlement.name()), entitlement.name());
        }
        assertTrue(service.isSSOEnabled());
        assertTrue(service.hasProfessionalOrBusinessLicense(Instant.now()));
    }
}
