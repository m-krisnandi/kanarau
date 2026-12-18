package com.kanarau.exercise.service;

import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.repository.ReviewerScopeRepository;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
public class ExerciseAccessService {
    private final UserRepository userRepository;
    private final ReviewerScopeRepository reviewerScopeRepository;

    public ExerciseAccessService(UserRepository userRepository, ReviewerScopeRepository reviewerScopeRepository) {
        this.userRepository = userRepository;
        this.reviewerScopeRepository = reviewerScopeRepository;
    }

    public Long requireUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Long userId)) {
            throw ApiException.unauthorized("Sesi login tidak valid");
        }
        if (!userRepository.existsById(userId)) throw ApiException.unauthorized("Pengguna tidak ditemukan");
        return userId;
    }

    public User requireAdmin() {
        User user = currentUser();
        if (!isAdmin(user)) throw ApiException.forbidden("Hanya admin yang memiliki izin ini");
        return user;
    }

    public User requireContentReviewer(String trackCode) {
        User user = currentUser();
        if (isAdmin(user)) return user;
        if (!"REVIEWER".equalsIgnoreCase(user.getRole())
                || !reviewerScopeRepository.existsByUserIdAndTrackCodeIgnoreCase(user.getId(), trackCode)) {
            throw ApiException.forbidden("Reviewer tidak memiliki akses ke track ini");
        }
        return user;
    }

    public boolean isAdmin(User user) {
        return user != null && "ADMIN".equalsIgnoreCase(user.getRole());
    }

    public User currentUser() {
        return userRepository.findById(requireUserId())
                .orElseThrow(() -> ApiException.unauthorized("Pengguna tidak ditemukan"));
    }
}
