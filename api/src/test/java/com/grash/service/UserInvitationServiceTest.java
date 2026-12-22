package com.grash.service;

import com.grash.model.Role;
import com.grash.model.UserInvitation;
import com.grash.repository.UserInvitationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Only the holder of an unexpired invitation link can use it. */
class UserInvitationServiceTest {

    private final UserInvitationRepository repository = mock(UserInvitationRepository.class);
    private final UserInvitationService service = new UserInvitationService(repository);
    private String token;
    private UserInvitation saved;

    @BeforeEach
    void issueOne() {
        token = service.issue("a@b.co", new Role());
        ArgumentCaptor<UserInvitation> captor = ArgumentCaptor.forClass(UserInvitation.class);
        verify(repository).save(captor.capture());
        saved = captor.getValue();
        when(repository.findByRole_IdAndEmailIgnoreCase(2L, "a@b.co")).thenReturn(List.of(saved));
    }

    @Test
    void theSecretIsLongRandomAndNotStored() {
        assertTrue(token.length() >= 40, token);
        assertNotEquals(token, saved.getTokenHash());
        assertNotEquals(token, service.issue("a@b.co", new Role()));
    }

    @Test
    void theRightSecretWorksForSevenDays() {
        assertTrue(service.findUsable(2L, "a@b.co", token).isPresent());
        Duration left = Duration.between(Instant.now(), saved.getExpiresAt().toInstant());
        assertTrue(left.compareTo(Duration.ofDays(7)) <= 0 && left.compareTo(Duration.ofDays(6)) > 0, left.toString());
    }

    @Test
    void wrongMissingOrExpiredSecretsAreRefused() {
        assertTrue(service.findUsable(2L, "a@b.co", token + "x").isEmpty());
        assertTrue(service.findUsable(2L, "a@b.co", "").isEmpty());
        assertTrue(service.findUsable(2L, "a@b.co", null).isEmpty());

        saved.setExpiresAt(Date.from(Instant.now().minusSeconds(1)));
        assertTrue(service.findUsable(2L, "a@b.co", token).isEmpty());
    }

    @Test
    void invitationsFromBeforeThisChangeCannotBeUsed() {
        saved.setTokenHash(null);
        saved.setExpiresAt(null);

        assertTrue(service.findUsable(2L, "a@b.co", token).isEmpty());
    }
}
