package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseDtos.AdminRevision;
import com.kanarau.exercise.dto.ExerciseDtos.AssetMetadata;
import com.kanarau.exercise.dto.ExerciseRequests.CreateModule;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.ExerciseRevision;
import com.kanarau.exercise.repository.ExerciseModuleRepository;
import com.kanarau.exercise.repository.ExerciseRevisionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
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
        "spring.flyway.enabled=true",
        "kanarau.assets.storage-path=target/content-import-test-assets"
})
class ContentImportServicePostgresTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("kanarau_import_test")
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
    @Autowired AssetService assetService;
    @Autowired ExerciseCatalogService catalogService;
    @Autowired UserRepository userRepository;
    @Autowired ExerciseModuleRepository moduleRepository;
    @Autowired ExerciseRevisionRepository revisionRepository;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void allCanonicalFixturesImportAsInvisibleIdempotentDrafts() throws Exception {
        Path fixtureDirectory = Path.of("..", "tools", "curriculum", "exercise", "fixtures");
        List<Path> fixtures;
        try (var paths = Files.list(fixtureDirectory)) {
            fixtures = paths.filter(path -> path.getFileName().toString().endsWith(".v1.json")).sorted().toList();
        }
        assertThat(fixtures).hasSize(6);
        Map<String, User> admins = new HashMap<>();

        for (Path fixture : fixtures) {
            CreateModule request = objectMapper.readValue(Files.readString(fixture), CreateModule.class);
            User admin = admins.computeIfAbsent(request.trackCode(), this::createAdmin);
            asUser(admin.getId());

            AdminRevision first = importService.importModule(request);
            AdminRevision repeated = importService.importModule(request);
            assertThat(repeated.id()).isEqualTo(first.id());
            assertThat(first.publicationStatus()).isEqualTo("DRAFT");
            assertThat(first.reviewStatus()).isEqualTo("UNREVIEWED");
            assertThat(first.origin()).isEqualTo("ORIGINAL");
            assertThat(first.provenance().path("publicationRights").asText()).isEqualTo("PENDING");
            assertThat(revisionRepository.findByModuleIdOrderByVersionDesc(first.moduleId())).hasSize(1);

            ExerciseModule module = moduleRepository.findById(first.moduleId()).orElseThrow();
            assertThat(module.getPublishedRevisionId()).isNull();
            assertThat(catalogService.listPublished(request.trackCode(), null, null, null))
                    .noneMatch(summary -> summary.id().equals(module.getId()));
            assertThatThrownBy(() -> catalogService.getPublished(module.getId()))
                    .isInstanceOfSatisfying(ApiException.class,
                            exception -> assertThat(exception.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
            assertThatThrownBy(() -> publicationService.publish(first.id()))
                    .isInstanceOfSatisfying(ApiException.class,
                            exception -> assertThat(exception.getStatus()).isEqualTo(HttpStatus.CONFLICT));
            ExerciseRevision unchanged = revisionRepository.findById(first.id()).orElseThrow();
            assertThat(unchanged.getReviewStatus()).isEqualTo("UNREVIEWED");

            if (request.skill().equals("LISTENING")) {
                assertThat(first.provenance().path("draftAudioScripts").isArray()).isTrue();
                assertThat(first.provenance().path("draftAudioScripts")).isNotEmpty();
            }
        }
    }

    @Test
    void learnerCannotImportCurriculum() throws Exception {
        Path fixture = Path.of("..", "tools", "curriculum", "exercise", "fixtures",
                "ja-jlpt-n5-particle-context.v1.json");
        CreateModule request = objectMapper.readValue(Files.readString(fixture), CreateModule.class);
        User learner = userRepository.saveAndFlush(new User(
                "import-learner-" + UUID.randomUUID() + "@example.test", "not-used", "Learner"));
        asUser(learner.getId());

        assertThatThrownBy(() -> importService.importModule(request))
                .isInstanceOfSatisfying(ApiException.class,
                        exception -> assertThat(exception.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    @Test
    void adminCanEditPreviouslyApprovedDraftAndClearsHistoricalApproval() throws Exception {
        Path fixture = Path.of("..", "tools", "curriculum", "exercise", "fixtures",
                "ja-jlpt-n5-particle-context.v1.json");
        ObjectNode requestNode = (ObjectNode) objectMapper.readTree(Files.readString(fixture));
        requestNode.put("moduleKey", "ja-edit-approved-" + UUID.randomUUID());
        CreateModule request = objectMapper.treeToValue(requestNode, CreateModule.class);
        User admin = createAdmin("JA");
        asUser(admin.getId());
        AdminRevision draft = importService.importModule(request);

        ExerciseRevision entity = revisionRepository.findById(draft.id()).orElseThrow();
        entity.setReviewStatus("APPROVED");
        entity.setApproverId(admin.getId());
        entity.setSubmittedAt(Instant.now().minusSeconds(120));
        entity.setApprovedAt(Instant.now().minusSeconds(60));
        revisionRepository.saveAndFlush(entity);

        ObjectNode contentNode = objectMapper.valueToTree(request.content());
        ((ObjectNode) contentNode.get("title")).put("en", "Edited particle practice");
        AdminRevision updated = importService.replaceContent(draft.id(), objectMapper.treeToValue(contentNode,
                com.kanarau.exercise.dto.ExerciseRequests.RevisionContent.class));

        assertThat(updated.title().path("en").asText()).isEqualTo("Edited particle practice");
        assertThat(updated.reviewStatus()).isEqualTo("UNREVIEWED");
        assertThat(updated.approverId()).isNull();
        ExerciseRevision saved = revisionRepository.findById(draft.id()).orElseThrow();
        assertThat(saved.getSubmittedAt()).isNull();
        assertThat(saved.getApprovedAt()).isNull();
    }

    @Test
    void legacyListeningRequiresAudioAndKeepsTtsAndReviewLabelsHonest() throws Exception {
        Path fixture = Path.of("..", "tools", "curriculum", "exercise", "fixtures",
                "en-toeic-listening-response-foundation.v1.json");
        ObjectNode requestNode = (ObjectNode) objectMapper.readTree(Files.readString(fixture));
        requestNode.put("moduleKey", "ja-legacy-listening-audio-gate");
        requestNode.put("trackCode", "JA");
        requestNode.put("examFamily", "JLPT");
        requestNode.put("levelCode", "N5");
        requestNode.put("sectionCode", "KADAI");
        ObjectNode content = (ObjectNode) requestNode.get("content");
        content.put("origin", "LEGACY");
        content.put("originalityDeclaration", "Existing legacy listening fixture; no new originality or review claim.");
        content.putNull("provenance");
        ((com.fasterxml.jackson.databind.node.ArrayNode) content.get("stimuli")).remove(1);
        ((com.fasterxml.jackson.databind.node.ArrayNode) content.get("questions")).remove(1);

        User admin = new User("legacy-listening-admin-" + UUID.randomUUID() + "@example.test", "not-used", "Legacy Admin");
        admin.setRole("ADMIN");
        admin = userRepository.saveAndFlush(admin);
        asUser(admin.getId());

        CreateModule withoutAudio = objectMapper.treeToValue(requestNode, CreateModule.class);
        AdminRevision draft = importService.importModule(withoutAudio);
        assertThatThrownBy(() -> publicationService.publish(draft.id()))
                .isInstanceOfSatisfying(ApiException.class,
                        exception -> assertThat(exception.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));

        AssetMetadata audio = assetService.upload(
                new MockMultipartFile("file", "legacy.ogg", "audio/ogg", new byte[]{0x4F, 0x67, 0x67, 0x53, 0, 1}),
                "CONTENT", "TTS", "JA", "ja", "Internal legacy transcript",
                objectMapper.createArrayNode(),
                objectMapper.createObjectNode().put("license", "Legacy rights review pending").put("source", "Existing Kanarau audio"),
                12.0);
        ObjectNode asset = objectMapper.createObjectNode();
        asset.put("assetId", audio.id());
        asset.put("role", "AUDIO");
        asset.put("position", 1);
        ((ObjectNode) content.get("stimuli").get(0)).withArray("assets").add(asset);
        importService.replaceContent(draft.id(), objectMapper.treeToValue(content,
                com.kanarau.exercise.dto.ExerciseRequests.RevisionContent.class));

        AdminRevision published = publicationService.publish(draft.id());
        assertThat(published.publicationStatus()).isEqualTo("PUBLISHED");
        assertThat(published.reviewStatus()).isEqualTo("UNREVIEWED");
        var publicExercise = catalogService.getPublished(published.moduleId());
        var publicAudio = publicExercise.content().stimuli().get(0).assets().get(0);
        assertThat(publicAudio.source()).isEqualTo("TTS");
        assertThat(publicAudio.reviewStatus()).isEqualTo("UNREVIEWED");
        assertThat(objectMapper.writeValueAsString(publicExercise))
                .doesNotContain("answerKey", "correctAnswer", "draftAudioScripts", "Internal legacy transcript");

        User learner = userRepository.saveAndFlush(new User(
                "legacy-listener-" + UUID.randomUUID() + "@example.test", "not-used", "Legacy Learner"));
        asUser(learner.getId());
        assertThat(assetService.loadAuthorized(audio.id()).metadata().getSource()).isEqualTo("TTS");
        assertThat(assetService.loadAuthorized(audio.id()).resource().exists()).isTrue();
    }

    private User createAdmin(String track) {
        String suffix = UUID.randomUUID().toString();
        User admin = new User("fixture-" + track.toLowerCase() + "-" + suffix + "@example.test", "not-used", "Fixture Admin");
        admin.setRole("ADMIN");
        return userRepository.saveAndFlush(admin);
    }

    private void asUser(Long userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userId, null, List.of()));
    }
}
