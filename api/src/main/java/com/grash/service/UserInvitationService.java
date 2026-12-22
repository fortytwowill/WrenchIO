package com.grash.service;

import com.grash.model.Role;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import com.grash.dto.UserInvitationMiniDTO;
import com.grash.model.UserInvitation;
import com.grash.repository.UserInvitationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UserInvitationService {
    public static final Duration LIFETIME = Duration.ofDays(7);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserInvitationRepository userInvitationRepository;

    public UserInvitation create(UserInvitation UserInvitation) {
        return userInvitationRepository.save(UserInvitation);
    }

    public Collection<UserInvitation> getAll() {
        return userInvitationRepository.findAll();
    }

    public void delete(Long id) {
        userInvitationRepository.deleteById(id);
    }

    public Optional<UserInvitation> findById(Long id) {
        return userInvitationRepository.findById(id);
    }

    /** Fork change: saves an invitation and returns the secret for its link. Only the hash is kept. */
    public String issue(String email, Role role) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        UserInvitation invitation = new UserInvitation(email, role);
        invitation.setTokenHash(hash(token));
        invitation.setExpiresAt(Date.from(Instant.now().plus(LIFETIME)));
        userInvitationRepository.save(invitation);
        return token;
    }

    /** The invitation this link was issued for, unless it has expired. */
    public Optional<UserInvitation> findUsable(Long roleId, String email, String token) {
        if (token == null || token.isBlank()) return Optional.empty();
        String hash = hash(token);
        Date now = new Date();
        return userInvitationRepository.findByRole_IdAndEmailIgnoreCase(roleId, email).stream()
                .filter(invitation -> hash.equals(invitation.getTokenHash()) && invitation.getExpiresAt().after(now))
                .findFirst();
    }

    /** Ends every earlier link this company gave to the address. */
    public void revoke(String email, Long companyId) {
        userInvitationRepository.deleteByEmailAndCompany(email, companyId);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available", e);
        }
    }

    public Collection<UserInvitationMiniDTO> getDistinctByCompanyInLastWeek(Long companyId) {
        Calendar cal = Calendar.getInstance();
        cal.add(Calendar.DAY_OF_YEAR, -7);
        Date weekAgo = cal.getTime();

        List<UserInvitation> invitations = userInvitationRepository.findPendingByCompanyAndCreatedAtAfter(companyId,
                weekAgo);

        return invitations.stream()
                .collect(Collectors.toMap(
                        inv -> inv.getEmail().toLowerCase(),
                        Function.identity(),
                        (inv1, inv2) -> inv1.getCreatedAt().after(inv2.getCreatedAt()) ? inv1 : inv2
                ))
                .values().stream()
                .map(inv -> new UserInvitationMiniDTO(inv.getEmail(), inv.getRole().getId(), inv.getRole().getName()))
                .collect(Collectors.toList());
    }

}
