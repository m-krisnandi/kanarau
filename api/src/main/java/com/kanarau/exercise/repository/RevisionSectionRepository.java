package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.RevisionSection;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface RevisionSectionRepository extends JpaRepository<RevisionSection, Long> {
    List<RevisionSection> findByParentRevisionIdOrderByPositionAsc(Long parentRevisionId);
    void deleteByParentRevisionId(Long parentRevisionId);
}
