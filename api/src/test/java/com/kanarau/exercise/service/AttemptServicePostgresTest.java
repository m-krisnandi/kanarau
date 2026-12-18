package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseDeckProgress;
import com.kanarau.course.entity.UserTrackStats;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.UserTrackStatsRepository;
import com.kanarau.exercise.dto.ExerciseDtos.AttemptView;
import com.kanarau.exercise.entity.AttemptResponse;
import com.kanarau.exercise.entity.ExerciseAttempt;
import com.kanarau.exercise.entity.ExerciseModule;
import com.kanarau.exercise.entity.ExerciseRevision;
import com.kanarau.exercise.entity.Question;
import com.kanarau.exercise.entity.QuestionOption;
import com.kanarau.exercise.repository.AttemptResponseRepository;
import com.kanarau.exercise.repository.ExerciseAttemptRepository;
import com.kanarau.exercise.repository.ExerciseModuleRepository;
import com.kanarau.exercise.repository.ExerciseRevisionRepository;
import com.kanarau.exercise.repository.QuestionOptionRepository;
import com.kanarau.exercise.repository.QuestionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK, properties = {
        "spring.profiles.active=test",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true"
})
class AttemptServicePostgresTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("kanarau_test")
            .withUsername("kanarau")
            .withPassword("kanarau_test");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    private final ObjectMapper mapper = new ObjectMapper();

    @Autowired AttemptService attemptService;
    @Autowired UserRepository userRepository;
    @Autowired ExerciseModuleRepository moduleRepository;
    @Autowired ExerciseRevisionRepository revisionRepository;
    @Autowired QuestionRepository questionRepository;
    @Autowired QuestionOptionRepository optionRepository;
    @Autowired ExerciseAttemptRepository attemptRepository;
    @Autowired AttemptResponseRepository responseRepository;
    @Autowired UserTrackStatsRepository trackStatsRepository;
    @Autowired CourseDeckRepository deckRepository;
    @Autowired CourseDeckProgressRepository deckProgressRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void startIsIdempotentAndAttemptKeepsItsOriginalRevision() throws Exception {
        User user = createUser();
        Fixture fixture = createFixture(user, "EN", 120, null);
        asUser(user.getId());

        AttemptView first = attemptService.start(fixture.module().getId(), "practice", "same-key");
        AttemptView retry = attemptService.start(fixture.module().getId(), "PRACTICE", "same-key");
        assertThat(retry.id()).isEqualTo(first.id());
        assertThat(attemptRepository.findByUserIdOrderByCreatedAtDesc(user.getId())).hasSize(1);
        assertThat(mapper.writeValueAsString(first.exercise()))
                .doesNotContain("answerKey", "correctAnswer");

        ExerciseRevision second = createRevision(fixture.module(), 2, user, 120);
        Question secondQuestion = createQuestion(second, 1, null);
        fixture.module().setPublishedRevisionId(second.getId());
        moduleRepository.saveAndFlush(fixture.module());

        AttemptView pinned = attemptService.get(first.id());
        assertThat(pinned.revisionId()).isEqualTo(fixture.revision().getId());
        assertThat(pinned.exercise().content().questions().get(0).id()).isEqualTo(fixture.question().getId());

        AttemptView newer = attemptService.start(fixture.module().getId(), "PRACTICE", "new-key");
        assertThat(newer.revisionId()).isEqualTo(second.getId());
        assertThat(newer.exercise().content().questions().get(0).id()).isEqualTo(secondQuestion.getId());
    }

    @Test
    void anotherUserCannotReadSaveOrSubmitAttempt() {
        User owner = createUser();
        User other = createUser();
        Fixture fixture = createFixture(owner, "JA", null, null);
        asUser(owner.getId());
        AttemptView attempt = attemptService.start(fixture.module().getId(), "PRACTICE", "owner-key");

        asUser(other.getId());
        assertApiStatus(() -> attemptService.get(attempt.id()), HttpStatus.NOT_FOUND);
        assertApiStatus(() -> attemptService.saveResponse(attempt.id(), fixture.question().getId(), choice("A"), 10L), HttpStatus.NOT_FOUND);
        assertApiStatus(() -> attemptService.submit(attempt.id()), HttpStatus.NOT_FOUND);

        asUser(owner.getId());
        AttemptView unchanged = attemptService.get(attempt.id());
        assertThat(unchanged.status()).isEqualTo("IN_PROGRESS");
        assertThat(unchanged.savedResponses()).isEmpty();
        assertThat(unchanged.result()).isNull();
    }

    @Test
    void serverIgnoresClientScoringAndMakesSubmitAndXpIdempotent() {
        User user = createUser();
        Fixture fixture = createFixture(user, "EN", null, null);
        asUser(user.getId());
        AttemptView attempt = attemptService.start(fixture.module().getId(), "PRACTICE", "score-key");
        ObjectNode tampered = choice("A");
        tampered.put("correct", false);
        tampered.put("points", -500);
        tampered.put("xpGained", 999_999);

        assertApiStatus(() -> attemptService.saveResponse(attempt.id(), 999_999_999L, choice("A"), 0L), HttpStatus.BAD_REQUEST);
        attemptService.saveResponse(attempt.id(), fixture.question().getId(), tampered, Long.MAX_VALUE);
        AttemptResponse saved = responseRepository.findByAttemptIdAndQuestionId(attempt.id(), fixture.question().getId()).orElseThrow();
        assertThat(saved.getResponseTimeMs()).isEqualTo(7_200_000L);
        assertThat(saved.getCorrect()).isNull();

        AttemptView submitted = attemptService.submit(attempt.id());
        assertThat(submitted.status()).isEqualTo("SUBMITTED");
        assertThat(submitted.result().rawPoints()).isEqualTo(1.0);
        assertThat(submitted.result().maxPoints()).isEqualTo(1.0);
        assertThat(submitted.result().accuracyPercent()).isEqualTo(100);
        assertThat(submitted.result().awardedXp()).isEqualTo(10);
        assertThat(submitted.result().scoreType()).isEqualTo("RAW_POINTS");
        assertThat(submitted.result().responses().get(0).correct()).isTrue();

        AttemptView retry = attemptService.submit(attempt.id());
        assertThat(retry.result().awardedXp()).isEqualTo(10);
        assertThat(userRepository.findById(user.getId()).orElseThrow().getTotalXp()).isEqualTo(10);
        UserTrackStats stats = trackStatsRepository.findByUserIdAndTrackCode(user.getId(), "EN").orElseThrow();
        assertThat(stats.getTotalXp()).isEqualTo(10);
        assertThat(stats.getVerifiedXp()).isEqualTo(10);
    }

    @Test
    void deadlineRejectsLateSavesAndGetSubmitsExpiredAttempt() {
        User user = createUser();
        Fixture fixture = createFixture(user, "MY", 60, null);
        asUser(user.getId());
        AttemptView attempt = attemptService.start(fixture.module().getId(), "TIMED", "deadline-key");
        attemptService.saveResponse(attempt.id(), fixture.question().getId(), choice("A"), 25L);
        jdbcTemplate.update("UPDATE exercise_attempts SET deadline_at = NOW() - INTERVAL '1 second' WHERE id = ?", attempt.id());

        assertApiStatus(() -> attemptService.saveResponse(attempt.id(), fixture.question().getId(), choice("B"), 25L), HttpStatus.CONFLICT);
        AttemptView expired = attemptService.get(attempt.id());
        assertThat(expired.status()).isEqualTo("EXPIRED");
        assertThat(expired.result().rawPoints()).isEqualTo(1.0);
        assertThat(expired.savedResponses().get(fixture.question().getId()).path("selected").get(0).asText()).isEqualTo("A");
        assertThat(attemptService.submit(attempt.id()).status()).isEqualTo("EXPIRED");
    }

    @Test
    void concurrentStartAndSubmitCannotCreateDuplicatesOrDoubleXp() throws Exception {
        User user = createUser();
        Fixture fixture = createFixture(user, "ID", null, null);
        asUser(user.getId());

        List<AttemptView> starts = concurrently(user.getId(), 6,
                () -> attemptService.start(fixture.module().getId(), "PRACTICE", "concurrent-start"));
        assertThat(starts).extracting(AttemptView::id).containsOnly(starts.get(0).id());
        assertThat(attemptRepository.findByUserIdOrderByCreatedAtDesc(user.getId())).hasSize(1);
        UUID attemptId = starts.get(0).id();
        attemptService.saveResponse(attemptId, fixture.question().getId(), choice("A"), 10L);

        List<AttemptView> submissions = concurrently(user.getId(), 6, () -> attemptService.submit(attemptId));
        assertThat(submissions).allSatisfy(view -> {
            assertThat(view.status()).isEqualTo("SUBMITTED");
            assertThat(view.result().rawPoints()).isEqualTo(1.0);
            assertThat(view.result().awardedXp()).isEqualTo(10);
        });
        assertThat(responseRepository.findByAttemptId(attemptId)).hasSize(1);
        assertThat(userRepository.findById(user.getId()).orElseThrow().getTotalXp()).isEqualTo(10);
        assertThat(trackStatsRepository.findByUserIdAndTrackCode(user.getId(), "ID").orElseThrow().getTotalXp()).isEqualTo(10);
    }

    @Test
    void deckProgressUsesDistinctVerifiedItemsAndRepeatAttemptsCannotFarmXp() {
        User user = createUser();
        CourseDeck deck = deckRepository.saveAndFlush(new CourseDeck(null, "ID", "BIPA-1", 900,
                "Test deck", "Test deck", "Test deck", "Test deck", 2));
        Long firstItem = createCourseItem(deck.getId(), 1);
        createCourseItem(deck.getId(), 2);
        Fixture fixture = createFixture(user, "ID", null, firstItem);
        asUser(user.getId());

        AttemptView first = attemptService.start(fixture.module().getId(), "PRACTICE", "deck-first");
        attemptService.saveResponse(first.id(), fixture.question().getId(), choice("A"), 10L);
        attemptService.submit(first.id());

        CourseDeckProgress deckProgress = deckProgressRepository.findByUserIdAndDeckId(user.getId(), deck.getId()).orElseThrow();
        assertThat(deckProgress.getProgressPercent()).isEqualTo(50);
        assertThat(deckProgress.getCompleted()).isFalse();
        assertThat(attemptService.progress("ID").itemsPracticed()).isEqualTo(1);
        assertThat(attemptService.progress("ID").objectiveResponses()).isEqualTo(1);
        assertThat(attemptService.progress("ID").correctResponses()).isEqualTo(1);

        AttemptView second = attemptService.start(fixture.module().getId(), "PRACTICE", "deck-second");
        attemptService.saveResponse(second.id(), fixture.question().getId(), choice("A"), 10L);
        AttemptView repeated = attemptService.submit(second.id());
        assertThat(repeated.result().awardedXp()).isZero();
        assertThat(attemptService.progress("ID").itemsPracticed()).isEqualTo(1);
        assertThat(attemptService.progress("ID").objectiveResponses()).isEqualTo(2);
        assertThat(deckProgressRepository.findByUserIdAndDeckId(user.getId(), deck.getId()).orElseThrow().getProgressPercent()).isEqualTo(50);
        assertThat(userRepository.findById(user.getId()).orElseThrow().getTotalXp()).isEqualTo(10);
    }

    private User createUser() {
        String suffix = UUID.randomUUID().toString();
        return userRepository.saveAndFlush(new User("attempt-" + suffix + "@example.test", "not-used", "Attempt Test"));
    }

    private Fixture createFixture(User author, String track, Integer timeLimit, Long sourceItemId) {
        String suffix = UUID.randomUUID().toString();
        ExerciseModule module = moduleRepository.saveAndFlush(new ExerciseModule(
                "attempt-test-" + suffix, track, "TEST", "TEST-1", "READING", null, "PRACTICE"));
        ExerciseRevision revision = createRevision(module, 1, author, timeLimit);
        Question question = createQuestion(revision, 1, sourceItemId);
        module.setPublishedRevisionId(revision.getId());
        moduleRepository.saveAndFlush(module);
        return new Fixture(module, revision, question);
    }

    private ExerciseRevision createRevision(ExerciseModule module, int version, User author, Integer timeLimit) {
        ObjectNode title = mapper.createObjectNode().put("en", "Attempt integration fixture");
        ExerciseRevision revision = new ExerciseRevision(module.getId(), version, title, author.getId(), "LEGACY");
        revision.setScoringPolicy(mapper.createObjectNode().put("type", "RAW_POINTS"));
        revision.setTimeLimitSeconds(timeLimit);
        revision.setPublicationStatus("PUBLISHED");
        revision.setReviewStatus("UNREVIEWED");
        revision.setPublishedAt(Instant.now());
        return revisionRepository.saveAndFlush(revision);
    }

    private Question createQuestion(ExerciseRevision revision, int position, Long sourceItemId) {
        ObjectNode prompt = mapper.createObjectNode().put("en", "Choose the recorded answer");
        ObjectNode answer = mapper.createObjectNode();
        answer.putArray("correct").add("A");
        ObjectNode explanation = mapper.createObjectNode().put("en", "Server-scored fixture explanation");
        Question question = questionRepository.saveAndFlush(new Question(revision.getId(), null, position,
                "SINGLE_CHOICE", prompt, answer, null, explanation, 1.0, sourceItemId));
        optionRepository.save(new QuestionOption(question.getId(), "A", mapper.createObjectNode().put("en", "Correct"), 1, null));
        optionRepository.save(new QuestionOption(question.getId(), "B", mapper.createObjectNode().put("en", "Incorrect"), 2, null));
        return question;
    }

    private Long createCourseItem(Long deckId, int sortOrder) {
        return jdbcTemplate.queryForObject("""
                INSERT INTO course_items (deck_id, track_code, level_code, target_text, item_type,
                    meaning_id, meaning_en, meaning_my, sort_order, is_active, review_status)
                VALUES (?, 'ID', 'BIPA-1', ?, 'VOCABULARY', 'arti', 'meaning', 'အဓိပ္ပာယ်', ?, TRUE, 'UNREVIEWED')
                RETURNING id
                """, Long.class, deckId, "Item " + sortOrder + " " + UUID.randomUUID(), sortOrder);
    }

    private ObjectNode choice(String key) {
        ObjectNode response = mapper.createObjectNode();
        response.putArray("selected").add(key);
        return response;
    }

    private void asUser(Long userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(userId, null, List.of()));
    }

    private void assertApiStatus(Runnable action, HttpStatus status) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ApiException.class,
                exception -> assertThat(exception.getStatus()).isEqualTo(status));
    }

    private <T> List<T> concurrently(Long userId, int count, Supplier<T> action) throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(count);
        CountDownLatch gate = new CountDownLatch(1);
        try {
            List<Future<T>> futures = java.util.stream.IntStream.range(0, count)
                    .mapToObj(index -> executor.submit(() -> {
                        gate.await();
                        asUser(userId);
                        try {
                            return action.get();
                        } finally {
                            SecurityContextHolder.clearContext();
                        }
                    })).toList();
            gate.countDown();
            java.util.ArrayList<T> results = new java.util.ArrayList<>();
            for (Future<T> future : futures) results.add(future.get(30, TimeUnit.SECONDS));
            return results;
        } finally {
            executor.shutdownNow();
        }
    }

    private record Fixture(ExerciseModule module, ExerciseRevision revision, Question question) {}
}
