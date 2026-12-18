package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ExerciseModule;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface ExerciseModuleRepository extends JpaRepository<ExerciseModule, Long> {
    Optional<ExerciseModule> findByModuleKey(String moduleKey);
}
