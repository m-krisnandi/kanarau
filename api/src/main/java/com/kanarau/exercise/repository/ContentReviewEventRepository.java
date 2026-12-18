package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ContentReviewEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ContentReviewEventRepository extends JpaRepository<ContentReviewEvent, Long> {
    List<ContentReviewEvent> findByRevisionIdOrderByCreatedAtAsc(Long revisionId);
}
