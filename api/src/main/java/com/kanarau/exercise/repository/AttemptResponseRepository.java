package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.AttemptResponse;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AttemptResponseRepository extends JpaRepository<AttemptResponse, Long> {
    List<AttemptResponse> findByAttemptId(UUID attemptId);
    Optional<AttemptResponse> findByAttemptIdAndQuestionId(UUID attemptId, Long questionId);

    @Query("""
            SELECT COUNT(DISTINCT q.sourceCourseItemId) FROM AttemptResponse r
            JOIN ExerciseAttempt a ON r.attemptId = a.id
            JOIN Question q ON r.questionId = q.id
            JOIN ExerciseModule m ON a.moduleId = m.id
            WHERE a.userId = :userId AND m.trackCode = :trackCode
              AND a.status IN ('SUBMITTED', 'EXPIRED') AND q.sourceCourseItemId IS NOT NULL
            """)
    long countDistinctSourceItems(@Param("userId") Long userId, @Param("trackCode") String trackCode);

    @Query("""
            SELECT COUNT(r) FROM AttemptResponse r
            JOIN ExerciseAttempt a ON r.attemptId = a.id
            JOIN Question q ON r.questionId = q.id
            JOIN ExerciseModule m ON a.moduleId = m.id
            WHERE a.userId = :userId AND m.trackCode = :trackCode
              AND a.status IN ('SUBMITTED', 'EXPIRED') AND q.sourceCourseItemId IS NOT NULL
            """)
    long countSourceItemResponses(@Param("userId") Long userId, @Param("trackCode") String trackCode);

    @Query("""
            SELECT COUNT(r) FROM AttemptResponse r
            JOIN ExerciseAttempt a ON r.attemptId = a.id
            JOIN Question q ON r.questionId = q.id
            JOIN ExerciseModule m ON a.moduleId = m.id
            WHERE a.userId = :userId AND m.trackCode = :trackCode
              AND a.status IN ('SUBMITTED', 'EXPIRED') AND q.sourceCourseItemId IS NOT NULL
              AND r.correct = TRUE
            """)
    long countCorrectSourceItemResponses(@Param("userId") Long userId, @Param("trackCode") String trackCode);

    @Query("""
            SELECT COUNT(DISTINCT q.sourceCourseItemId) FROM AttemptResponse r
            JOIN ExerciseAttempt a ON r.attemptId = a.id
            JOIN Question q ON r.questionId = q.id
            JOIN CourseItem i ON q.sourceCourseItemId = i.id
            WHERE a.userId = :userId AND a.status IN ('SUBMITTED', 'EXPIRED') AND i.deckId = :deckId
            """)
    long countDistinctSourceItemsForDeck(@Param("userId") Long userId, @Param("deckId") Long deckId);

    interface ActivitySummary {
        UUID getAttemptId();
        long getResponseCount();
        long getCorrectCount();
    }

    @Query("""
            SELECT r.attemptId AS attemptId, COUNT(r) AS responseCount,
                   COALESCE(SUM(CASE WHEN r.correct = TRUE THEN 1 ELSE 0 END), 0) AS correctCount
            FROM AttemptResponse r
            WHERE r.attemptId IN :attemptIds AND r.correct IS NOT NULL
            GROUP BY r.attemptId
            """)
    List<ActivitySummary> summarizeObjectiveResponses(@Param("attemptIds") Collection<UUID> attemptIds);
}
