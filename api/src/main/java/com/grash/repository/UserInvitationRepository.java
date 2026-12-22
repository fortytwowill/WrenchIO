package com.grash.repository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.transaction.annotation.Transactional;
import com.grash.model.UserInvitation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Date;
import java.util.List;

public interface UserInvitationRepository extends JpaRepository<UserInvitation, Long> {
    List<UserInvitation> findByRole_IdAndEmailIgnoreCase(Long id, String email);

    @Modifying
    @Transactional
    @Query("DELETE FROM UserInvitation u WHERE lower(u.email) = lower(:email) AND u.createdBy IN " +
            "(SELECT us.id FROM User us WHERE us.company.id = :companyId)")
    void deleteByEmailAndCompany(@Param("email") String email, @Param("companyId") Long companyId);

    @Query("SELECT u FROM UserInvitation u WHERE u.createdBy IN " +
            "(SELECT us.id FROM User us WHERE us.company.id = :companyId) " +
            "AND u.createdAt >= :since " +
            "AND NOT EXISTS (SELECT u2 FROM User u2 WHERE lower(u2.email) = lower(u.email))")
    List<UserInvitation> findPendingByCompanyAndCreatedAtAfter(@Param("companyId") Long companyId,
                                                               @Param("since") Date since);
}

