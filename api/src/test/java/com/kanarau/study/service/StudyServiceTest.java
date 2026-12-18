package com.kanarau.study.service;

import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseDeckProgress;
import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.entity.UserTrackStats;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.course.repository.UserTrackStatsRepository;
import com.kanarau.kotoba.repository.KotobaRepository;
import com.kanarau.progress.service.ProgressService;
import com.kanarau.review.repository.ReviewLogRepository;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.review.service.SrsAlgorithm;
import com.kanarau.study.dto.QuizAnswerDto;
import com.kanarau.study.dto.SubmitSessionRequest;
import com.kanarau.study.repository.StudySessionRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StudyServiceTest {
    private static final Long USER_ID = 1L;

    private final StudySessionRepository sessionRepository = mock(StudySessionRepository.class);
    private final UserProgressRepository progressRepository = mock(UserProgressRepository.class);
    private final ReviewLogRepository reviewLogRepository = mock(ReviewLogRepository.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final SrsAlgorithm srsAlgorithm = mock(SrsAlgorithm.class);
    private final ProgressService progressService = mock(ProgressService.class);
    private final UserTrackStatsRepository trackStatsRepository = mock(UserTrackStatsRepository.class);
    private final KotobaRepository kotobaRepository = mock(KotobaRepository.class);
    private final CourseDeckRepository courseDeckRepository = mock(CourseDeckRepository.class);
    private final CourseDeckProgressRepository deckProgressRepository = mock(CourseDeckProgressRepository.class);
    private final CourseItemRepository courseItemRepository = mock(CourseItemRepository.class);
    private final StudyService service = new StudyService(
            sessionRepository,
            progressRepository,
            reviewLogRepository,
            userRepository,
            srsAlgorithm,
            progressService,
            trackStatsRepository,
            kotobaRepository,
            courseDeckRepository,
            deckProgressRepository,
            courseItemRepository
    );

    @Test
    void courseCompletionUsesServerAnswersAndDoesNotRepeatXp() {
        User user = new User("learner@example.com", "hash", "Learner");
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user));
        when(courseDeckRepository.findById(61L)).thenReturn(Optional.of(deck(61L)));
        when(courseItemRepository.countByDeckIdAndActiveTrue(61L)).thenReturn(1L);
        CourseItem item = courseItem(701L, 61L, "EN");
        when(courseItemRepository.findAllById(any())).thenReturn(List.of(item));
        UserTrackStats stats = new UserTrackStats(USER_ID, "EN");
        stats.setTotalXp(50);
        when(trackStatsRepository.findByUserIdAndTrackCode(USER_ID, "EN")).thenReturn(Optional.of(stats));
        when(deckProgressRepository.findByUserIdAndDeckId(USER_ID, 61L)).thenReturn(Optional.empty());
        when(progressService.computeStreak(USER_ID, "EN")).thenReturn(3);
        SubmitSessionRequest request = request(61L, answer("701", 701L, "buku", false));

        Map<String, Object> first = service.submitSession(USER_ID, request);

        assertEquals(1, first.get("correct_count"));
        assertEquals(1, first.get("total_cards"));
        assertEquals(10, first.get("xp_gained"));
        assertEquals(60, first.get("total_xp"));
        assertEquals(10, first.get("verified_xp"));
        assertEquals(0, user.getTotalXp());
        ArgumentCaptor<CourseDeckProgress> progressCaptor = ArgumentCaptor.forClass(CourseDeckProgress.class);
        verify(deckProgressRepository).save(progressCaptor.capture());
        CourseDeckProgress deckProgress = progressCaptor.getValue();
        assertEquals(100, deckProgress.getProgressPercent());
        assertTrue(deckProgress.getCompleted());

        when(deckProgressRepository.findByUserIdAndDeckId(USER_ID, 61L)).thenReturn(Optional.of(deckProgress));
        Map<String, Object> repeated = service.submitSession(USER_ID, request);

        assertEquals(0, repeated.get("xp_gained"));
        assertEquals(60, repeated.get("total_xp"));
        assertEquals(10, repeated.get("verified_xp"));
    }

    @Test
    void courseSessionRejectsClientCorrectnessAndXpClaims() {
        when(userRepository.findByIdForUpdate(USER_ID))
                .thenReturn(Optional.of(new User("learner@example.com", "hash", "Learner")));
        when(courseDeckRepository.findById(61L)).thenReturn(Optional.of(deck(61L)));
        when(courseItemRepository.countByDeckIdAndActiveTrue(61L)).thenReturn(1L);
        CourseItem item = courseItem(701L, 61L, "EN");
        when(courseItemRepository.findAllById(any())).thenReturn(List.of(item));
        when(deckProgressRepository.findByUserIdAndDeckId(USER_ID, 61L)).thenReturn(Optional.empty());
        when(trackStatsRepository.findByUserIdAndTrackCode(USER_ID, "EN")).thenReturn(Optional.empty());

        Map<String, Object> result = service.submitSession(USER_ID,
                request(61L, answer("701", 701L, "wrong", true)));

        assertEquals(0, result.get("correct_count"));
        assertEquals(0, result.get("xp_gained"));
        assertEquals(0, result.get("total_xp"));
    }

    @Test
    void courseSessionRejectsAnItemFromAnotherDeck() {
        when(userRepository.findByIdForUpdate(USER_ID))
                .thenReturn(Optional.of(new User("learner@example.com", "hash", "Learner")));
        when(courseDeckRepository.findById(61L)).thenReturn(Optional.of(deck(61L)));
        when(courseItemRepository.countByDeckIdAndActiveTrue(61L)).thenReturn(1L);
        CourseItem item = courseItem(701L, 62L, "EN");
        when(courseItemRepository.findAllById(any())).thenReturn(List.of(item));

        ApiException error = assertThrows(ApiException.class, () -> service.submitSession(USER_ID,
                request(61L, answer("701", 701L, "buku", true))));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatus());
        verify(sessionRepository, never()).save(any());
        verify(deckProgressRepository, never()).save(any());
    }

    @Test
    void mixedCoursePracticeRecordsServerScoreWithoutDeckXp() {
        when(userRepository.findByIdForUpdate(USER_ID))
                .thenReturn(Optional.of(new User("learner@example.com", "hash", "Learner")));
        CourseItem item = courseItem(701L, 61L, "EN");
        when(courseItemRepository.findAllById(any())).thenReturn(List.of(item));
        when(trackStatsRepository.findByUserIdAndTrackCode(USER_ID, "EN")).thenReturn(Optional.empty());

        Map<String, Object> result = service.submitSession(USER_ID,
                request(0L, answer("701", 701L, "book", true)));

        assertEquals(1, result.get("correct_count"));
        assertEquals(0, result.get("xp_gained"));
        verify(courseDeckRepository, never()).findById(any());
        verify(deckProgressRepository, never()).save(any());
    }

    private SubmitSessionRequest request(Long deckId, QuizAnswerDto answer) {
        return new SubmitSessionRequest(deckId, 999, 999, 100, 1500L, 999999, "EN", List.of(answer));
    }

    private QuizAnswerDto answer(String cardId, Long itemId, String selected, boolean clientCorrect) {
        return new QuizAnswerDto(cardId, itemId, selected, "client answer", clientCorrect, 1500L, "good");
    }

    private CourseDeck deck(Long id) {
        return new CourseDeck(id, "EN", "BEGINNER", 1, "Books", "Buku", "Books", "စာအုပ်", 1);
    }

    private CourseItem courseItem(Long id, Long deckId, String track) {
        CourseItem item = mock(CourseItem.class);
        when(item.getId()).thenReturn(id);
        when(item.getDeckId()).thenReturn(deckId);
        when(item.getTrackCode()).thenReturn(track);
        when(item.getMeaningId()).thenReturn("buku");
        when(item.getMeaningEn()).thenReturn("book");
        when(item.getMeaningMy()).thenReturn("စာအုပ်");
        when(item.isActive()).thenReturn(true);
        return item;
    }
}
