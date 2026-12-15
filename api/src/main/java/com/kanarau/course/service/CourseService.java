package com.kanarau.course.service;

import com.kanarau.auth.dto.UserDto;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.common.model.JlptLevel;
import com.kanarau.course.dto.*;
import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.registry.CourseTrackRegistry;
import com.kanarau.course.repository.CourseItemRepository;
import org.springframework.data.domain.PageRequest;
import com.kanarau.course.strategy.CourseTrackStrategy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Service
public class CourseService {

    private final CourseTrackRegistry trackRegistry;
    private final UserRepository userRepository;
    private final CourseItemRepository itemRepository;

    public CourseService(CourseTrackRegistry trackRegistry, UserRepository userRepository, CourseItemRepository itemRepository) {
        this.itemRepository = itemRepository;
        this.trackRegistry = trackRegistry;
        this.userRepository = userRepository;
    }

    public List<CourseTrackDto> listTracks(String myLang) {
        List<CourseTrackDto> result = new ArrayList<>();
        for (CourseTrackStrategy strategy : trackRegistry.getAllStrategies()) {
            result.add(strategy.getTrackInfo(myLang));
        }
        return result;
    }

    public List<CourseLevelDto> listLevels(String trackCode, String myLang) {
        CourseTrackStrategy strategy = trackRegistry.getStrategy(trackCode);
        return strategy.getLevels(myLang);
    }

    public List<CourseDeckDto> listDecks(String trackCode, String levelCode, String myLang, Long userId) {
        CourseTrackStrategy strategy = trackRegistry.getStrategy(trackCode);
        return strategy.getDecks(levelCode, myLang, userId);
    }

    public List<CourseCardDto> getDeckCards(String trackCode, Long deckId, String myLang) {
        CourseTrackStrategy strategy = trackRegistry.getStrategy(trackCode);
        return strategy.getDeckCards(deckId, myLang);
    }

    @Transactional
    /**
     * Course dictionary: search one track's items by target text, romanization or meaning.
     * An empty query lists the given level (or the whole track) so the page is useful before typing.
     */
    public List<CourseDictionaryEntryDto> searchItems(String trackCode, String query, String levelCode, String myLang, int limit) {
        String track = trackCode == null ? "" : trackCode.trim().toUpperCase();
        String q = query == null ? "" : query.trim().toLowerCase();
        String level = (levelCode == null || levelCode.isBlank()) ? null : levelCode.trim();
        int size = Math.max(1, Math.min(limit, 200));
        String pattern = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        List<CourseItem> items = itemRepository.search(track, level, pattern, PageRequest.of(0, size));
        List<CourseDictionaryEntryDto> result = new ArrayList<>(items.size());
        for (CourseItem item : items) {
            result.add(new CourseDictionaryEntryDto(
                    item.getId(),
                    item.getDeckId(),
                    item.getLevelCode(),
                    item.getTargetText(),
                    item.getRomanization(),
                    item.getItemType(),
                    item.getLocalizedMeaning(myLang),
                    item.getLocalizedNotes(myLang),
                    item.getExampleTarget(),
                    item.getLocalizedExample(myLang)
            ));
        }
        return result;
    }

    public UserDto switchCourse(Long userId, SwitchCourseRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Pengguna tidak ditemukan"));

        // Explanations in the language being learned make every quiz answer identical to its prompt.
        if (req.myLanguage() != null && req.targetLanguage() != null
                && req.myLanguage().trim().equalsIgnoreCase(req.targetLanguage().trim())) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Bahasa pengantar tidak boleh sama dengan bahasa yang dipelajari");
        }

        if (req.myLanguage() != null && !req.myLanguage().isBlank()) {
            user.setPreferredLanguage(req.myLanguage().trim().toLowerCase());
        }

        if (req.targetLanguage() != null && !req.targetLanguage().isBlank()) {
            user.setTargetLanguage(req.targetLanguage().trim().toLowerCase());
        }

        if (req.levelCode() != null && !req.levelCode().isBlank()) {
            user.setCurrentTrackLevel(req.levelCode().trim());
            // If Japanese track, also sync currentLevel enum
            if ("ja".equalsIgnoreCase(req.targetLanguage()) || "JA".equalsIgnoreCase(req.trackCode())) {
                try {
                    user.setCurrentLevel(JlptLevel.valueOf(req.levelCode().trim().toUpperCase()));
                } catch (Exception ignored) {}
            }
        }

        user = userRepository.save(user);
        return UserDto.from(user);
    }
}
