package com.grash;

import com.grash.model.User;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.util.Collection;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import com.grash.dto.UserSignupRequest;
import com.grash.model.*;
import com.grash.model.enums.*;
import com.grash.repository.GeneralPreferencesRepository;
import com.grash.service.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jetbrains.annotations.NotNull;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.ZoneId;
import java.util.*;

@Component
@RequiredArgsConstructor
@Slf4j
public class ApplicationInitializer implements SmartInitializingSingleton {

    /** Fork change: upstream shipped this password for every installation. It must never stay in use. */
    static final String PUBLIC_DEFAULT_PASSWORD = "pls_change_me";
    static final String SUPER_ADMIN_EMAIL = "superadmin@test.com";
    private static final int MIN_SUPER_ADMIN_PASSWORD_LENGTH = 12;

    private final UserService userService;
    private final UserInvitationService userInvitationService;
    private final GeneralPreferencesRepository generalPreferencesRepository;
    private final RoleService roleService;
    private final CompanyService companyService;
    private final SubscriptionPlanService subscriptionPlanService;
    private final ScheduleService scheduleService;
    private final PasswordEncoder passwordEncoder;

    /** While set, this is the super admin's password. When empty, nobody knows it. */
    @Value("${super-admin.password:}")
    private String superAdminPassword;

    @Value("${cloud-version}")
    private boolean cloudVersion;

    @Override
    public void afterSingletonsInstantiated() {
        log.info("Starting application initialization...");

        try {
            log.info("Initializing super admin...");
            initializeSuperAdmin();

            log.info("Initializing subscription plans...");
            initializeSubscriptionPlans();

            log.info("Updating default roles...");
            roleService.updateDefaultRoles();

//            if (!cloudVersion) scheduleService.findActive().forEach(scheduleService::reScheduleWorkOrder);

            userService.checkUsageBasedLimit(0);


            log.info("Application initialization completed successfully");
        } catch (Exception e) {
            log.error("Application initialization failed", e);
            throw new RuntimeException("Failed to initialize application", e);
        }
    }

    private void initializeSuperAdmin() {
        // Find or create the super admin role
        Role savedSuperAdminRole = roleService.findByCodeAndRoleType(RoleCode.ADMIN, RoleType.ROLE_SUPER_ADMIN)
                .stream().findFirst().orElseGet(() -> {
                    log.info("Creating super admin role...");
                    Company company = companyService.create(new Company());
                    return roleService.create(Role.builder()
                            .name("Super admin")
                            .companySettings(company.getCompanySettings())
                            .code(RoleCode.ADMIN)
                            .roleType(RoleType.ROLE_SUPER_ADMIN)
                            .build());
                });

        Collection<User> superAdmins =
                userService.findByCompany(savedSuperAdminRole.getCompanySettings().getCompany().getId());
        if (superAdmins.isEmpty()) {
            log.info("Creating super admin user...");
            UserSignupRequest signupRequest = getSuperAdminSignupRequest(savedSuperAdminRole);
            signupRequest.setInvitationToken(
                    userInvitationService.issue(signupRequest.getEmail(), savedSuperAdminRole));
            userService.signup(signupRequest);
        } else {
            log.info("Super admin user already exists");
            superAdmins.forEach(this::secureSuperAdmin);
        }
    }

    /** Applies the configured password, or locks out the public default on an existing installation. */
    void secureSuperAdmin(User user) {
        if (!SUPER_ADMIN_EMAIL.equalsIgnoreCase(user.getEmail())) return;
        boolean configured = !superAdminPassword.isBlank();
        // Checked before comparing, so a public default is refused even when it already matches.
        String next = initialSuperAdminPassword();
        boolean upToDate = configured
                ? passwordEncoder.matches(next, user.getPassword())
                : !passwordEncoder.matches(PUBLIC_DEFAULT_PASSWORD, user.getPassword());
        if (upToDate) return;
        user.setPassword(passwordEncoder.encode(next));
        userService.invalidateSessions(user);
        log.warn(configured
                ? "Super admin password set from SUPER_ADMIN_PASSWORD"
                : "Replaced the public default super admin password. Set SUPER_ADMIN_PASSWORD to choose one.");
    }

    String initialSuperAdminPassword() {
        if (superAdminPassword.isBlank()) return UUID.randomUUID().toString();
        // BCrypt refuses more than 72 bytes.
        if (superAdminPassword.length() < MIN_SUPER_ADMIN_PASSWORD_LENGTH
                || superAdminPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || PUBLIC_DEFAULT_PASSWORD.equals(superAdminPassword))
            throw new IllegalStateException("SUPER_ADMIN_PASSWORD must be at least "
                    + MIN_SUPER_ADMIN_PASSWORD_LENGTH + " characters, at most 72 bytes, and not the public default");
        return superAdminPassword;
    }

    private void initializeSubscriptionPlans() {
        if (!subscriptionPlanService.existByCode("FREE")) {
            log.info("Creating FREE subscription plan...");
            subscriptionPlanService.create(SubscriptionPlan.builder()
                    .code("FREE")
                    .name("Free")
                    .monthlyCostPerUser(0)
                    .yearlyCostPerUser(0).build());
        }

        if (!subscriptionPlanService.existByCode("STARTER")) {
            log.info("Creating STARTER subscription plan...");
            subscriptionPlanService.create(SubscriptionPlan.builder()
                    .code("STARTER")
                    .name("Starter")
                    .features(new HashSet<>(Arrays.asList(
                            PlanFeatures.PREVENTIVE_MAINTENANCE,
                            PlanFeatures.CHECKLIST,
                            PlanFeatures.FILE,
                            PlanFeatures.METER,
                            PlanFeatures.ADDITIONAL_COST,
                            PlanFeatures.ADDITIONAL_TIME)))
                    .monthlyCostPerUser(10)
                    .yearlyCostPerUser(100).build());
        }

        if (!subscriptionPlanService.existByCode("PROFESSIONAL")) {
            log.info("Creating PROFESSIONAL subscription plan...");
            subscriptionPlanService.create(SubscriptionPlan.builder()
                    .code("PROFESSIONAL")
                    .name("Professional")
                    .monthlyCostPerUser(15)
                    .features(new HashSet<>(Arrays.asList(
                            PlanFeatures.PREVENTIVE_MAINTENANCE,
                            PlanFeatures.CHECKLIST,
                            PlanFeatures.FILE,
                            PlanFeatures.METER,
                            PlanFeatures.ADDITIONAL_COST,
                            PlanFeatures.ADDITIONAL_TIME,
                            PlanFeatures.REQUEST_CONFIGURATION,
                            PlanFeatures.SIGNATURE,
                            PlanFeatures.ANALYTICS,
                            PlanFeatures.IMPORT_CSV,
                            PlanFeatures.REQUEST_PORTAL
                    )))
                    .yearlyCostPerUser(150).build());
        }

        if (!subscriptionPlanService.existByCode("BUSINESS")) {
            log.info("Creating BUSINESS subscription plan...");
            subscriptionPlanService.create(SubscriptionPlan.builder()
                    .code("BUSINESS")
                    .name("Business")
                    .monthlyCostPerUser(40)
                    .features(new HashSet<>(Arrays.asList(PlanFeatures.values())))
                    .yearlyCostPerUser(400).build());
        }
    }


    @NotNull
    private UserSignupRequest getSuperAdminSignupRequest(Role savedSuperAdminRole) {
        UserSignupRequest signupRequest = new UserSignupRequest();
        signupRequest.setRole(savedSuperAdminRole);
        signupRequest.setEmail(SUPER_ADMIN_EMAIL);
        signupRequest.setPassword(initialSuperAdminPassword());
        signupRequest.setFirstName("Super");
        signupRequest.setLastName("Admin");
        signupRequest.setPhone("");
        signupRequest.setCompanyName("Super Admin");
        signupRequest.setEmployeesCount(3);
        signupRequest.setLanguage(Language.EN);
        return signupRequest;
    }
}
