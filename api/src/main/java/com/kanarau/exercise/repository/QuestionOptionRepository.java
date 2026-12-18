package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.QuestionOption;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;

public interface QuestionOptionRepository extends JpaRepository<QuestionOption, Long> {
    List<QuestionOption> findByQuestionIdInOrderByQuestionIdAscPositionAsc(Collection<Long> questionIds);
    List<QuestionOption> findByQuestionIdOrderByPositionAsc(Long questionId);
    void deleteByQuestionIdIn(Collection<Long> questionIds);
}
