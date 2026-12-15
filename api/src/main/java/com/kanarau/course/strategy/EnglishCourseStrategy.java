package com.kanarau.course.strategy;

import com.kanarau.course.dto.CourseCardDto;
import com.kanarau.course.dto.CourseDeckDto;
import com.kanarau.course.dto.CourseLevelDto;
import com.kanarau.course.dto.CourseTrackDto;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseDeckProgress;
import com.kanarau.course.entity.CourseLevel;
import com.kanarau.course.entity.CourseTrack;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.course.repository.CourseLevelRepository;
import com.kanarau.course.repository.CourseTrackRepository;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * English exam preparation: two separate paths, TOEIC (TOEIC-1..3) and IELTS (IELTS-1..3).
 * Content is seeded by V27 from tools/curriculum/data_en and read from the database like
 * the Indonesian and Burmese tracks.
 */
@Component
public class EnglishCourseStrategy implements CourseTrackStrategy {

    private static final String TRACK = "EN";
    private static final String DEFAULT_LEVEL = "TOEIC-1";

    private final CourseTrackRepository trackRepository;
    private final CourseLevelRepository levelRepository;
    private final CourseDeckRepository deckRepository;
    private final CourseItemRepository itemRepository;
    private final CourseDeckProgressRepository courseDeckProgressRepository;

    public EnglishCourseStrategy(CourseTrackRepository trackRepository,
                                 CourseLevelRepository levelRepository,
                                 CourseDeckRepository deckRepository,
                                 CourseItemRepository itemRepository,
                                 CourseDeckProgressRepository courseDeckProgressRepository) {
        this.trackRepository = trackRepository;
        this.levelRepository = levelRepository;
        this.deckRepository = deckRepository;
        this.itemRepository = itemRepository;
        this.courseDeckProgressRepository = courseDeckProgressRepository;
    }

    @Override
    public String getTrackCode() {
        return TRACK;
    }

    @Override
    public String getTargetLanguage() {
        return "en";
    }

    @Override
    public CourseTrackDto getTrackInfo(String myLang) {
        Optional<CourseTrack> track = trackRepository.findById(TRACK);
        if (track.isPresent()) {
            return CourseTrackDto.from(track.get(), myLang);
        }
        String title = "my".equalsIgnoreCase(myLang) ? "အင်္ဂလိပ်ဘာသာစကား" : ("id".equalsIgnoreCase(myLang) ? "Bahasa Inggris" : "English");
        String desc = "my".equalsIgnoreCase(myLang)
                ? "TOEIC နှင့် IELTS စာမေးပွဲအတွက် သီးခြားသင်ခန်းစာများ။"
                : ("id".equalsIgnoreCase(myLang)
                ? "Persiapan ujian TOEIC dan IELTS dengan materi terpisah untuk tiap ujian."
                : "TOEIC and IELTS exam preparation with separate material for each exam.");
        return new CourseTrackDto(TRACK, title, "en", "EN", desc);
    }

    @Override
    public List<CourseLevelDto> getLevels(String myLang) {
        List<CourseLevel> levels = levelRepository.findByIdTrackCodeOrderBySortOrderAsc(TRACK);
        List<CourseLevelDto> dtoList = new ArrayList<>();
        for (CourseLevel l : levels) {
            dtoList.add(CourseLevelDto.from(l, myLang));
        }
        return dtoList;
    }

    @Override
    public List<CourseDeckDto> getDecks(String levelCode, String myLang, Long userId) {
        String level = (levelCode != null && !levelCode.isBlank()) ? levelCode.trim() : DEFAULT_LEVEL;
        List<CourseDeck> decks = deckRepository.findByTrackCodeAndLevelCodeOrderByDayNumberAsc(TRACK, level);
        if (decks.isEmpty() && !DEFAULT_LEVEL.equals(level)) {
            // Legacy CEFR-* codes from before V27 fall back to the first TOEIC level.
            decks = deckRepository.findByTrackCodeAndLevelCodeOrderByDayNumberAsc(TRACK, DEFAULT_LEVEL);
        }

        Map<Long, Integer> progressMap = new HashMap<>();
        if (userId != null) {
            for (CourseDeckProgress p : courseDeckProgressRepository.findByUserIdAndTrackCode(userId, TRACK)) {
                progressMap.put(p.getDeckId(), p.getProgressPercent());
            }
        }

        List<CourseDeckDto> list = new ArrayList<>();
        for (CourseDeck d : decks) {
            list.add(CourseDeckDto.from(d, myLang, progressMap.getOrDefault(d.getId(), 0)));
        }
        return list;
    }

    @Override
    public List<CourseCardDto> getDeckCards(Long deckId, String myLang) {
        return CourseCardAssembler.build(itemRepository, TRACK, deckId, myLang);
    }
}
