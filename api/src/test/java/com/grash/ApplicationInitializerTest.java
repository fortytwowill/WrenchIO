package com.grash;

import com.grash.model.User;
import com.grash.service.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** The super admin must never keep the password that is printed in the public source. */
class ApplicationInitializerTest {

    private final PasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private final UserService userService = mock(UserService.class);
    private final ApplicationInitializer initializer =
            new ApplicationInitializer(userService, null, null, null, null, null, null, encoder);
    private final User admin = new User();

    @BeforeEach
    void defaultInstallation() {
        admin.setEmail("superadmin@test.com");
        admin.setPassword(encoder.encode("pls_change_me"));
        configure("");
    }

    private void configure(String password) {
        ReflectionTestUtils.setField(initializer, "superAdminPassword", password);
    }

    @Test
    void publicDefaultIsReplacedAndSessionsEnd() {
        initializer.secureSuperAdmin(admin);

        assertFalse(encoder.matches("pls_change_me", admin.getPassword()));
        verify(userService).invalidateSessions(admin);
    }

    @Test
    void configuredPasswordIsAppliedOnceAndThenLeftAlone() {
        configure("a-long-chosen-password");

        initializer.secureSuperAdmin(admin);
        initializer.secureSuperAdmin(admin);

        assertTrue(encoder.matches("a-long-chosen-password", admin.getPassword()));
        verify(userService, times(1)).invalidateSessions(admin);
    }

    @Test
    void ownPasswordSurvivesRestartWhenNothingIsConfigured() {
        String own = encoder.encode("changed-in-the-app-1");
        admin.setPassword(own);

        initializer.secureSuperAdmin(admin);

        assertEquals(own, admin.getPassword());
        verifyNoInteractions(userService);
    }

    @Test
    void weakConfiguredPasswordStopsStartup() {
        for (String weak : new String[]{"short", "pls_change_me", "x".repeat(73)}) {
            configure(weak);
            assertThrows(IllegalStateException.class, () -> initializer.secureSuperAdmin(admin), weak);
        }
    }

    @Test
    void generatedPasswordFitsTheHasher() {
        assertDoesNotThrow(() -> encoder.encode(initializer.initialSuperAdminPassword()));
    }

    @Test
    void otherAccountsAreNeverTouched() {
        admin.setEmail("owner@example.com");

        initializer.secureSuperAdmin(admin);

        assertTrue(encoder.matches("pls_change_me", admin.getPassword()));
        verifyNoInteractions(userService);
    }
}
