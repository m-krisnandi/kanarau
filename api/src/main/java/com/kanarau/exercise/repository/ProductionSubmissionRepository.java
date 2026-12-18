package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.ProductionSubmission;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface ProductionSubmissionRepository extends JpaRepository<ProductionSubmission, Long> {
    Optional<ProductionSubmission> findByResponseId(Long responseId);
    Optional<ProductionSubmission> findByRecordingAssetId(Long recordingAssetId);
    void deleteByRecordingAssetId(Long recordingAssetId);
}
