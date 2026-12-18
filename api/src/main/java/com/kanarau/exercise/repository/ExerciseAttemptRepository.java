package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ExerciseAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.time.Instant;

public interface ExerciseAttemptRepository extends JpaRepository<ExerciseAttempt, UUID> {
    Optional<ExerciseAttempt> findByIdAndUserId(UUID id, Long userId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM ExerciseAttempt a WHERE a.id = :id AND a.userId = :userId")
    Optional<ExerciseAttempt> findOwnedForUpdate(@Param("id") UUID id, @Param("userId") Long userId);
    Optional<ExerciseAttempt> findByUserIdAndClientIdempotencyKey(Long userId, String clientIdempotencyKey);
    boolean existsByUserIdAndModuleIdAndStatus(Long userId, Long moduleId, String status);
    boolean existsByUserIdAndModuleIdAndStatusAndIdNot(Long userId, Long moduleId, String status, UUID id);
    boolean existsByUserIdAndModuleIdAndStatusInAndIdNot(Long userId, Long moduleId, Collection<String> statuses, UUID id);
    List<ExerciseAttempt> findByUserIdOrderByCreatedAtDesc(Long userId);

    @Query("""
            SELECT a FROM ExerciseAttempt a JOIN ExerciseModule m ON a.moduleId = m.id
            WHERE a.userId = :userId AND m.trackCode = :trackCode AND a.status IN ('SUBMITTED', 'EXPIRED')
            ORDER BY a.submittedAt DESC
            """)
    List<ExerciseAttempt> findCompletedByUserAndTrack(@Param("userId") Long userId,
                                                       @Param("trackCode") String trackCode);

    @Query("""
            SELECT a FROM ExerciseAttempt a JOIN ExerciseModule m ON a.moduleId = m.id
            WHERE a.userId = :userId AND m.trackCode = :trackCode AND a.status IN ('SUBMITTED', 'EXPIRED')
              AND a.submittedAt >= :start AND a.submittedAt < :end
            ORDER BY a.submittedAt DESC
            """)
    List<ExerciseAttempt> findCompletedByUserAndTrackAndDateRange(@Param("userId") Long userId,
                                                                   @Param("trackCode") String trackCode,
                                                                   @Param("start") Instant start,
                                                                   @Param("end") Instant end);
}
