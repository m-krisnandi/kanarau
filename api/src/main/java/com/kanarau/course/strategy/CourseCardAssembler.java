package com.kanarau.course.strategy;

import com.kanarau.course.dto.CourseCardDto;
import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.repository.CourseItemRepository;

import java.util.*;

/**
 * Builds quiz cards for database-backed course tracks (ID, MY).
 *
 * Distractors are drawn from the same track AND level as the deck, so a BIPA-5 card never
 * offers BIPA-1 answers. Any option that merely repeats the prompt (e.g. "Selamat pagi" for
 * "Selamat pagi") is discarded, and items whose answer equals the prompt are skipped.
 */
final class CourseCardAssembler {

    private static final int CHOICE_COUNT = 4;

    private CourseCardAssembler() {}

    static List<CourseCardDto> build(CourseItemRepository itemRepository, String trackCode,
                                     Long deckId, String myLang) {
        List<CourseItem> items = itemRepository.findByDeckIdAndActiveTrueOrderBySortOrderAsc(deckId);
        if (items.isEmpty()) {
            return List.of();
        }
        String levelCode = items.get(0).getLevelCode();
        List<CourseItem> pool = itemRepository.findByTrackCodeAndLevelCodeAndActiveTrueOrderBySortOrderAsc(trackCode, levelCode);

        List<CourseCardDto> cards = new ArrayList<>();
        for (CourseItem item : items) {
            String meaning = item.getLocalizedMeaning(myLang);
            if (meaning == null || meaning.isBlank() || sameText(meaning, item.getTargetText())) {
                continue;
            }
            cards.add(new CourseCardDto(
                    item.getId(),
                    item.getTargetText(),
                    item.getRomanization(),
                    item.getItemType(),
                    meaning,
                    item.getLocalizedNotes(myLang),
                    item.getExampleTarget(),
                    item.getLocalizedExample(myLang),
                    generateChoices(item, meaning, pool, myLang)
            ));
        }
        return cards;
    }

    private static List<String> generateChoices(CourseItem item, String correct, List<CourseItem> pool, String myLang) {
        Set<String> options = new LinkedHashSet<>();
        options.add(correct);

        List<CourseItem> sameType = new ArrayList<>();
        List<CourseItem> otherType = new ArrayList<>();
        for (CourseItem cand : pool) {
            if (Objects.equals(cand.getId(), item.getId())) continue;
            if (item.getItemType() != null && item.getItemType().equalsIgnoreCase(cand.getItemType())) {
                sameType.add(cand);
            } else {
                otherType.add(cand);
            }
        }
        Collections.shuffle(sameType);
        Collections.shuffle(otherType);

        for (List<CourseItem> group : List.of(sameType, otherType)) {
            for (CourseItem cand : group) {
                if (options.size() >= CHOICE_COUNT) break;
                String candMeaning = cand.getLocalizedMeaning(myLang);
                if (candMeaning == null || candMeaning.isBlank()) continue;
                if (sameText(candMeaning, correct) || sameText(candMeaning, item.getTargetText())) continue;
                options.add(candMeaning);
            }
        }

        List<String> result = new ArrayList<>(options);
        Collections.shuffle(result);
        return result;
    }

    private static boolean sameText(String a, String b) {
        return a != null && b != null && a.trim().equalsIgnoreCase(b.trim());
    }
}
