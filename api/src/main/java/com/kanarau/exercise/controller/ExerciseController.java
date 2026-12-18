package com.kanarau.exercise.controller;

import com.kanarau.common.dto.ApiResponse;
import com.kanarau.exercise.dto.ExerciseDtos.*;
import com.kanarau.exercise.dto.ExerciseRequests.StartAttempt;
import com.kanarau.exercise.service.AttemptService;
import com.kanarau.exercise.service.ExerciseCatalogService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/exercises")
public class ExerciseController {
    private final ExerciseCatalogService catalogService;
    private final AttemptService attemptService;

    public ExerciseController(ExerciseCatalogService catalogService, AttemptService attemptService) {
        this.catalogService = catalogService;
        this.attemptService = attemptService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<ModuleSummary>>> list(
            @RequestParam(required = false) String track,
            @RequestParam(required = false) String level,
            @RequestParam(required = false) String skill,
            @RequestParam(required = false) String kind) {
        return ResponseEntity.ok(ApiResponse.ok(catalogService.listPublished(track, level, skill, kind)));
    }

    @GetMapping("/{moduleId}")
    public ResponseEntity<ApiResponse<ExerciseDetail>> detail(@PathVariable Long moduleId) {
        return ResponseEntity.ok(ApiResponse.ok(catalogService.getPublished(moduleId)));
    }

    @PostMapping("/{moduleId}/attempts")
    public ResponseEntity<ApiResponse<AttemptView>> start(@PathVariable Long moduleId,
                                                           @Valid @RequestBody StartAttempt request) {
        return ResponseEntity.ok(ApiResponse.ok(attemptService.start(moduleId, request.mode(), request.clientIdempotencyKey())));
    }
}
