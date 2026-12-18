package com.kanarau.course.repository;

import com.kanarau.course.entity.CourseItem;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CourseItemRepository extends JpaRepository<CourseItem, Long> {
    List<CourseItem> findByDeckIdOrderBySortOrderAsc(Long deckId);
    List<CourseItem> findByDeckIdAndActiveTrueOrderBySortOrderAsc(Long deckId);
    long countByDeckIdAndActiveTrue(Long deckId);
    List<CourseItem> findByTrackCodeAndLevelCodeOrderBySortOrderAsc(String trackCode, String levelCode);
    List<CourseItem> findByTrackCodeAndLevelCodeAndActiveTrueOrderBySortOrderAsc(String trackCode, String levelCode);

    /** Case-insensitive search over the target text, romanization and every localized meaning of one track. */
    @Query("""
            SELECT i FROM CourseItem i
            WHERE i.trackCode = :track
              AND (:level IS NULL OR i.levelCode = :level)
              AND (LOWER(i.targetText) LIKE :pattern
                   OR LOWER(COALESCE(i.romanization, '')) LIKE :pattern
                   OR LOWER(COALESCE(i.meaningId, '')) LIKE :pattern
                   OR LOWER(COALESCE(i.meaningEn, '')) LIKE :pattern
                   OR LOWER(COALESCE(i.meaningMy, '')) LIKE :pattern)
            ORDER BY i.levelCode, i.deckId, i.sortOrder
            """)
    List<CourseItem> search(@Param("track") String track, @Param("level") String level,
                            @Param("pattern") String pattern, Pageable pageable);
}
