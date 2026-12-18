package com.kanarau.exercise.repository;

import com.kanarau.exercise.entity.StimulusAsset;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;

public interface StimulusAssetRepository extends JpaRepository<StimulusAsset, Long> {
    List<StimulusAsset> findByStimulusIdIn(Collection<Long> stimulusIds);
    List<StimulusAsset> findByStimulusId(Long stimulusId);
    void deleteByStimulusId(Long stimulusId);

    @Query("""
            SELECT CASE WHEN COUNT(sa) > 0 THEN TRUE ELSE FALSE END FROM StimulusAsset sa
            JOIN Stimulus s ON sa.stimulusId = s.id
            JOIN ExerciseRevision r ON s.revisionId = r.id
            WHERE sa.assetId = :assetId AND r.publicationStatus = 'PUBLISHED'
            """)
    boolean isPublishedContentAsset(@Param("assetId") Long assetId);

    @Query("""
            SELECT DISTINCT m.trackCode FROM StimulusAsset sa
            JOIN Stimulus s ON sa.stimulusId = s.id
            JOIN ExerciseRevision r ON s.revisionId = r.id
            JOIN ExerciseModule m ON r.moduleId = m.id
            WHERE sa.assetId = :assetId
            """)
    List<String> findTrackCodesForAsset(@Param("assetId") Long assetId);
}
