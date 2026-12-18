package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseDtos.QuestionView;
import com.kanarau.exercise.dto.ExerciseRequests.CreateModule;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.Question;
import com.kanarau.exercise.repository.ExerciseModuleRepository;
import com.kanarau.exercise.repository.ExerciseRevisionRepository;
import com.kanarau.exercise.repository.QuestionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
        "spring.profiles.active=test",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true"
})
class LegacyStaticContentImportServicePostgresTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("kanarau_legacy_static_import_test")
            .withUsername("kanarau")
            .withPassword("kanarau_test");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired ObjectMapper objectMapper;
    @Autowired ContentImportService importService;
    @Autowired PublicationService publicationService;
    @Autowired ExerciseCatalogService catalogService;
    @Autowired ObjectiveScoringService scoringService;
    @Autowired UserRepository userRepository;
    @Autowired ExerciseModuleRepository moduleRepository;
    @Autowired ExerciseRevisionRepository revisionRepository;
    @Autowired QuestionRepository questionRepository;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void staticJapaneseFixturesRemainIdempotentDraftsAndPreserveStarScoring() throws Exception {
        Path fixtureDirectory = Path.of("..", "tools", "curriculum", "exercise", "legacy-fixtures");
        List<Path> fixtures;
        try (var paths = Files.list(fixtureDirectory)) {
            fixtures = paths.filter(path -> path.getFileName().toString().endsWith(".v1.json")).sorted().toList();
        }
        assertThat(fixtures).hasSize(56);
        JsonNode exportManifest = objectMapper.readTree(Files.readString(fixtureDirectory.resolve("export-manifest.json")));
        assertThat(exportManifest.path("sourceWarnings")).hasSize(17);
        assertThat(exportManifest.path("audioAssetsRequiringUpload").asInt()).isEqualTo(22);

        User admin = new User("legacy-static-admin-" + UUID.randomUUID() + "@example.test", "not-used", "Legacy Static Admin");
        admin.setRole("ADMIN");
        admin = userRepository.saveAndFlush(admin);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(admin.getId(), null, List.of()));

        Map<String, Long> revisionIds = new HashMap<>();
        long expectedQuestions = 0;
        long listeningModules = 0;
        Long starRevisionId = null;
        for (Path fixture : fixtures) {
            CreateModule request = objectMapper.readValue(Files.readString(fixture), CreateModule.class);
            expectedQuestions += request.content().questions().size();
            AdminRevision first = importService.importModule(request);
            AdminRevision repeated = importService.importModule(request);
            assertThat(repeated.id()).isEqualTo(first.id());
            assertThat(revisionIds.put(request.moduleKey(), first.id())).isNull();
            assertThat(first.origin()).isEqualTo("LEGACY");
            assertThat(first.publicationStatus()).isEqualTo("DRAFT");
            assertThat(first.reviewStatus()).isEqualTo("UNREVIEWED");
            assertThat(first.approverId()).isNull();
            assertThat(first.provenance().path("publicationRights").asText()).isEqualTo("PENDING");
            ExerciseModule module = moduleRepository.findById(first.moduleId()).orElseThrow();
            assertThat(module.getPublishedRevisionId()).isNull();
            if ("LISTENING".equals(request.skill())) {
                listeningModules++;
                assertThat(first.provenance().path("draftAudioScripts")).hasSize(request.content().stimuli().size());
                assertThatThrownBy(() -> publicationService.publish(first.id()))
                        .isInstanceOfSatisfying(ApiException.class,
                                exception -> assertThat(exception.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
            }
            if (starRevisionId == null && first.questions().stream().anyMatch(question ->
                    "ORDERING".equals(question.interactionType()) && question.answerKey().has("starPosition"))) {
                starRevisionId = first.id();
            }
        }
        assertThat(revisionRepository.count()).isEqualTo(56);
        assertThat(questionRepository.count()).isEqualTo(expectedQuestions);
        assertThat(listeningModules).isEqualTo(12);
        assertThat(catalogService.listPublished("JA", null, null, null)).isEmpty();
        assertThat(starRevisionId).isNotNull();

        AdminRevision publishedStar = publicationService.publish(starRevisionId);
        assertThat(publishedStar.publicationStatus()).isEqualTo("PUBLISHED");
        assertThat(publishedStar.reviewStatus()).isEqualTo("UNREVIEWED");
        QuestionView publicStar = catalogService.getPublished(publishedStar.moduleId()).content().questions().stream()
                .filter(question -> question.interactionConfig() != null && question.interactionConfig().has("starPosition"))
                .findFirst().orElseThrow();
        int starPosition = publicStar.interactionConfig().path("starPosition").asInt();
        assertThat(starPosition).isEqualTo(2);
        assertThat(objectMapper.writeValueAsString(publicStar))
                .contains("starPosition")
                .doesNotContain("answerKey", "correct", "correctAnswer");

        Question serverQuestion = questionRepository.findById(publicStar.id()).orElseThrow();
        String[] correct = objectMapper.convertValue(serverQuestion.getAnswerKey().path("correct"), String[].class);
        assertThat(correct).hasSize(4);
        String[] validDifferentOrder = {correct[3], correct[1], correct[2], correct[0]};
        String[] wrongStar = {correct[0], correct[1], correct[3], correct[2]};
        assertThat(scoringService.score(serverQuestion, objectMapper.createObjectNode()
                .set("ordered", objectMapper.valueToTree(validDifferentOrder))).correct()).isTrue();
        assertThat(scoringService.score(serverQuestion, objectMapper.createObjectNode()
                .set("ordered", objectMapper.valueToTree(wrongStar))).correct()).isFalse();
    }
}
