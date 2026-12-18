package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.Question;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface QuestionRepository extends JpaRepository<Question, Long> {
    List<Question> findByRevisionIdOrderByPositionAsc(Long revisionId);
    void deleteByRevisionId(Long revisionId);
}
