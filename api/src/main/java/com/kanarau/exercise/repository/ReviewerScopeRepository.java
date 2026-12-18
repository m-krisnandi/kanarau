package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ReviewerScope;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ReviewerScopeRepository extends JpaRepository<ReviewerScope, Long> {
    boolean existsByUserIdAndTrackCodeIgnoreCase(Long userId, String trackCode);
    List<ReviewerScope> findByUserId(Long userId);
    void deleteByUserIdAndTrackCodeIgnoreCase(Long userId, String trackCode);
}
