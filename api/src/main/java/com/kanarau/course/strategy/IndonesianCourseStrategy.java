package com.kanarau.course.strategy;

import com.kanarau.course.dto.CourseCardDto;
import com.kanarau.course.dto.CourseDeckDto;
import com.kanarau.course.dto.CourseLevelDto;
import com.kanarau.course.dto.CourseTrackDto;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseLevel;
import com.kanarau.course.entity.CourseTrack;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.course.repository.CourseLevelRepository;
import com.kanarau.course.repository.CourseTrackRepository;
import org.springframework.stereotype.Component;

import java.util.*;

import com.kanarau.course.entity.CourseDeckProgress;
import com.kanarau.course.repository.CourseDeckProgressRepository;

@Component
public class IndonesianCourseStrategy implements CourseTrackStrategy {

    private final CourseTrackRepository trackRepository;
    private final CourseLevelRepository levelRepository;
    private final CourseDeckRepository deckRepository;
    private final CourseItemRepository itemRepository;
    private final CourseDeckProgressRepository courseDeckProgressRepository;

    public IndonesianCourseStrategy(CourseTrackRepository trackRepository,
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
        return "ID";
    }

    @Override
    public String getTargetLanguage() {
        return "id";
    }

    @Override
    public CourseTrackDto getTrackInfo(String myLang) {
        Optional<CourseTrack> track = trackRepository.findById("ID");
        if (track.isPresent()) {
            return CourseTrackDto.from(track.get(), myLang);
        }
        String title = "my".equalsIgnoreCase(myLang) ? "အင်ဒိုနီးရှားဘာသာစကား" : ("en".equalsIgnoreCase(myLang) ? "Indonesian" : "Bahasa Indonesia");
        String desc = "my".equalsIgnoreCase(myLang)
                ? "အခြေခံနှုတ်ဆက်စကားများမှ အဆင့်မြင့် BIPA နှင့် UKBI စာမေးပွဲအထိ အင်ဒိုနီးရှားစကားကို လေ့လာပါ။"
                : ("en".equalsIgnoreCase(myLang)
                ? "Learn Indonesian from daily essentials to advanced BIPA and UKBI proficiency."
                : "Pelajari Bahasa Indonesia dari percakapan dasar hingga standar kemahiran BIPA & UKBI.");
        return new CourseTrackDto("ID", title, "id", "🇮🇩", desc);
    }

    @Override
    public List<CourseLevelDto> getLevels(String myLang) {
        List<CourseLevel> levels = levelRepository.findByIdTrackCodeOrderBySortOrderAsc("ID");
        if (!levels.isEmpty()) {
            List<CourseLevelDto> dtoList = new ArrayList<>();
            for (CourseLevel l : levels) {
                dtoList.add(CourseLevelDto.from(l, myLang));
            }
            return dtoList;
        }

        return List.of(
                level("BIPA-1", "BIPA 1", 1, myLang, "အခြေခံ- နှုတ်ဆက်ခြင်း၊ မိမိကိုယ်ကို မိတ်ဆက်ခြင်းနှင့် နေ့စဉ်လိုအပ်ချက်များ", "Beginner: greetings, self-introduction & daily needs", "Pemula: salam, perkenalan diri & kebutuhan sehari-hari"),
                level("BIPA-2", "BIPA 2", 2, myLang, "အခြေခံအဆင့်- နေ့စဉ်ဘဝ၊ ဈေးဝယ်ခြင်းနှင့် လမ်းညွှန်", "Elementary: routines, shopping & directions", "Dasar: rutinitas, belanja & arah"),
                level("BIPA-3", "BIPA 3", 3, myLang, "အလယ်အလတ်အစ- အတွေ့အကြုံ၊ အစီအစဉ်နှင့် ber-, me-, di- ရှေ့ဆက်များ", "Lower-intermediate: experiences, plans & affixes", "Madya awal: pengalaman, rencana & imbuhan ber-, me-, di-"),
                level("BIPA-4", "BIPA 4", 4, myLang, "အလယ်အလတ်- အလုပ်ခွင်၊ အများပြည်သူဝန်ဆောင်မှုနှင့် သတင်း", "Intermediate: work, public services & news", "Madya: dunia kerja, layanan publik & berita"),
                level("BIPA-5", "BIPA 5", 5, myLang, "အလယ်အလတ်အထက်- လူမှုရေးပြဿနာ၊ ဆင်ခြေပေးခြင်းနှင့် တရားဝင်စာ", "Upper-intermediate: social issues, argumentation & formal letters", "Madya atas: isu sosial, argumentasi & surat resmi"),
                level("BIPA-6", "BIPA 6", 6, myLang, "အဆင့်မြင့်- ပညာရပ်ဆိုင်ရာဘာသာစကားနှင့် ပရော်ဖက်ရှင်နယ်တင်ပြချက်", "Advanced: academic & professional language", "Lanjut: bahasa akademik & profesional"),
                level("BIPA-7", "BIPA 7", 7, myLang, "ကျွမ်းကျင်- စကားပုံ၊ စာပေ၊ ဥပဒေနှင့် မူဝါဒဘာသာစကား", "Mastery: proverbs, literature, legal & policy language", "Mahir: peribahasa, sastra, bahasa hukum & kebijakan")
        );
    }

    private static CourseLevelDto level(String code, String name, int sort, String myLang,
                                        String descMy, String descEn, String descId) {
        String desc = "my".equalsIgnoreCase(myLang) ? descMy : ("en".equalsIgnoreCase(myLang) ? descEn : descId);
        return new CourseLevelDto("ID", code, name, desc, sort);
    }

    @Override
    public List<CourseDeckDto> getDecks(String levelCode, String myLang, Long userId) {
        String level = (levelCode != null && !levelCode.isBlank()) ? levelCode.trim() : "BIPA-1";
        List<CourseDeck> decks = deckRepository.findByTrackCodeAndLevelCodeOrderByDayNumberAsc("ID", level);

        Map<Long, Integer> progressMap = new HashMap<>();
        if (userId != null) {
            List<CourseDeckProgress> userProg = courseDeckProgressRepository.findByUserIdAndTrackCode(userId, "ID");
            for (CourseDeckProgress p : userProg) {
                progressMap.put(p.getDeckId(), p.getProgressPercent());
            }
        }

        List<CourseDeckDto> list = new ArrayList<>();
        for (CourseDeck d : decks) {
            int pct = progressMap.getOrDefault(d.getId(), 0);
            list.add(CourseDeckDto.from(d, myLang, pct));
        }
        return list;
    }

    @Override
    public List<CourseCardDto> getDeckCards(Long deckId, String myLang) {
        return CourseCardAssembler.build(itemRepository, "ID", deckId, myLang);
    }
}
