package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.ExerciseRevision;
import com.kanarau.exercise.repository.ContentReviewEventRepository;
import com.kanarau.exercise.repository.ExerciseModuleRepository;
import com.kanarau.exercise.repository.ExerciseRevisionRepository;
import com.kanarau.exercise.repository.QuestionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
        "spring.profiles.active=test",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true"
})
class LegacyCourseMigrationServicePostgresTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("kanarau_legacy_migration_test")
            .withUsername("kanarau")
            .withPassword("kanarau_test");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired LegacyCourseMigrationService migrationService;
    @Autowired ExerciseCatalogService catalogService;
    @Autowired UserRepository userRepository;
    @Autowired ExerciseModuleRepository moduleRepository;
    @Autowired ExerciseRevisionRepository revisionRepository;
    @Autowired QuestionRepository questionRepository;
    @Autowired ContentReviewEventRepository reviewEventRepository;
    @Autowired ObjectMapper objectMapper;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @SuppressWarnings("unchecked")
    void seededLegacyMigrationIsIdempotentAndPublishesOnlyHonestLegacyRevisions() throws Exception {
        User admin = new User("legacy-admin-" + UUID.randomUUID() + "@example.test", "not-used", "Legacy Test Admin");
        admin.setRole("ADMIN");
        admin = userRepository.saveAndFlush(admin);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(admin.getId(), null, List.of()));

        Map<String, Object> preview = migrationService.preview();
        assertThat((Integer) preview.get("decks")).isPositive();
        assertThat((Integer) preview.get("nonEmptyDecks")).isPositive();
        long sourceItems = ((Number) preview.get("sourceItems")).longValue();
        assertThat(sourceItems).isPositive();

        Map<String, Object> first = migrationService.migrate();
        List<Long> revisionIds = (List<Long>) first.get("revisionIds");
        assertThat(first.get("modules")).isEqualTo(preview.get("nonEmptyDecks"));
        assertThat(first.get("emptyDecks")).isEqualTo(preview.get("emptyDecks"));
        assertThat(revisionIds).hasSize((Integer) preview.get("nonEmptyDecks")).doesNotHaveDuplicates();
        assertThat(questionRepository.count()).isEqualTo(sourceItems);
        long revisionCount = revisionRepository.count();
        long reviewEventCount = reviewEventRepository.count();

        for (Long revisionId : revisionIds) {
            ExerciseRevision revision = revisionRepository.findById(revisionId).orElseThrow();
            assertThat(revision.getOrigin()).isEqualTo("LEGACY");
            assertThat(revision.getPublicationStatus()).isEqualTo("PUBLISHED");
            assertThat(revision.getReviewStatus()).isEqualTo("UNREVIEWED");
            assertThat(revision.getApproverId()).isNull();
            ExerciseModule module = moduleRepository.findById(revision.getModuleId()).orElseThrow();
            assertThat(module.getPublishedRevisionId()).isEqualTo(revisionId);
        }

        ExerciseModule firstModule = moduleRepository.findById(
                revisionRepository.findById(revisionIds.get(0)).orElseThrow().getModuleId()).orElseThrow();
        assertThat(objectMapper.writeValueAsString(catalogService.getPublished(firstModule.getId())))
                .doesNotContain("answerKey", "correctAnswer", "rubric");

        Map<String, Object> repeated = migrationService.migrate();
        assertThat(repeated.get("revisionIds")).isEqualTo(revisionIds);
        assertThat(repeated.get("modules")).isEqualTo(first.get("modules"));
        assertThat(repeated.get("emptyDecks")).isEqualTo(first.get("emptyDecks"));
        assertThat(revisionRepository.count()).isEqualTo(revisionCount);
        assertThat(questionRepository.count()).isEqualTo(sourceItems);
        assertThat(reviewEventRepository.count()).isEqualTo(reviewEventCount);
    }
}
