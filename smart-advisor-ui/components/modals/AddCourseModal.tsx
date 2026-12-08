"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Search, X } from "lucide-react";
import { fetchWithRetry } from "@/lib/fetch-retry";
import { safeStorage } from "@/lib/safe-storage";
import { COHORT_STORAGE_KEY, curriculumFilesFor } from "@/lib/study-plan";
import { useToast } from "../ui/Toast";

interface CourseOption {
    code: string;
    name: string;
    credits: number;
}

interface AddCourseModalProps {
    isOpen: boolean;
    onClose: () => void;
    semesterId: number | null;
    existingCourses?: { code: string }[];
    onSuccess: () => void;
}

export default function AddCourseModal({ isOpen, onClose, semesterId, existingCourses = [], onSuccess }: Readonly<AddCourseModalProps>) {
    const { toast } = useToast();
    const [newCourse, setNewCourse] = useState({ code: "", name: "", credits: 3 });
    const [availableCourses, setAvailableCourses] = useState<CourseOption[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        let isMounted = true;

        const loadCurriculum = async () => {
            try {
                const files = curriculumFilesFor(safeStorage.get(COHORT_STORAGE_KEY));
                const responses = await Promise.all(files.map(f => fetchWithRetry(f, { retries: 2 })));
                if (responses.every(r => r.ok) && isMounted) {
                    const curricula = await Promise.all(responses.map(r => r.json())) as Array<{
                        shared?: Record<string, Array<{ code?: string; name?: string; ch?: number }>>;
                        majors?: Record<string, Record<string, Array<{ code?: string; name?: string; ch?: number }>>>;
                    }>;
                    const uniqueCourses = new Map<string, CourseOption>();

                    const processList = (list?: Array<{ code?: string; name?: string; ch?: number }>) => {
                        if (!list) return;
                        list.forEach(c => {
                            if (c.code && c.name) {
                                uniqueCourses.set(c.code, { code: c.code, name: c.name, credits: c.ch ?? 3 }); // 0-CH courses (7102, 8100) stay 0
                            }
                        });
                    };

                    for (const curriculum of curricula) {
                        if (curriculum.shared) {
                            processList(curriculum.shared.university_requirements);
                            processList(curriculum.shared.college_requirements);
                            processList(curriculum.shared.university_electives);
                        }

                        if (curriculum.majors) {
                            Object.values(curriculum.majors).forEach((m) => {
                                processList(m.university_requirements);
                                processList(m.college_requirements);
                                processList(m.department_requirements);
                                processList(m.electives);
                                processList(m.work_market_requirements);
                                processList(m.university_electives);
                                processList(m.apprenticeship_requirements);
                            });
                        }
                    }
                    setAvailableCourses(Array.from(uniqueCourses.values()));
                }
            } catch (err) {
                console.error("Failed to load curriculum", err);
            }
        };
        
        if (availableCourses.length === 0) {
            loadCurriculum();
        }
        
        return () => { isMounted = false; };
    }, [isOpen, availableCourses.length]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && isOpen && !isSubmitting) {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, isSubmitting, onClose]);

    if (!isOpen) return null;

    const filteredSuggestions = availableCourses.filter(c => {
        const alreadyAdded = existingCourses.some(existingCourse => 
            existingCourse.code.toUpperCase() === c.code.toUpperCase()
        );
        if (alreadyAdded) return false;
        
        return c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
               c.name.toLowerCase().includes(searchQuery.toLowerCase());
    }).slice(0, 10);

    const handleAddCourse = async () => {
        setError(null);
        if (!semesterId) {
            setError("No active semester found. Please create a semester first.");
            return;
        }

        if (!newCourse.code || !newCourse.name) {
            setError("Please provide both Course Code and Course Name.");
            return;
        }
        
        const isDuplicate = existingCourses.some(c => 
            c.code.toUpperCase() === newCourse.code.toUpperCase()
        );
        
        if (isDuplicate) {
            toast("This course is already added to the semester.", "error");
            return;
        }
        
        setIsSubmitting(true);
        try {
            const res = await fetchWithRetry("/api/planner/courses", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    semester_id: semesterId,
                    ...newCourse
                }),
                // No retries: a retried POST can add the course twice.
                retries: 0
            });
            if (res.ok) {
                setNewCourse({ code: "", name: "", credits: 3 });
                setSearchQuery("");
                setError(null);
                toast("Course added successfully!", "success");
                onSuccess();
                onClose();
            } else {
                const errorData = await res.json();
                setError(errorData.error || "Failed to add course.");
            }
        } catch (err) {
            setError(`Failed to add course: ${err instanceof Error ? err.message : 'Network error'}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[100] flex items-center justify-center px-4">
                <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                    onClick={() => {
                        if (!isSubmitting) onClose();
                    }}
                />
                <motion.div
                    initial={{ scale: 0.95, y: 20, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.95, y: 20, opacity: 0 }}
                    className="relative w-full max-w-sm bg-white border border-black/10 rounded-3xl p-6 shadow-2xl overflow-visible"
                >
                    <button
                        onClick={onClose}
                        disabled={isSubmitting}
                        className="absolute top-4 right-4 p-2 text-gray-500 hover:text-gray-900 hover:bg-black/10 rounded-full transition-colors disabled:opacity-50"
                    >
                        <X className="w-5 h-5" />
                    </button>

                    <h3 className="text-xl font-bold mb-4 text-gray-900">Add Course</h3>
                    <div className="space-y-4">
                        {error && (
                            <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-500 text-xs rounded-xl">
                                {error}
                            </div>
                        )}
                        <div className="relative">
                            <label htmlFor="search-db" className="text-xs uppercase text-gray-500/50 tracking-widest font-bold pl-1">Search Course (Database)</label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400/50" />
                                <input
                                    id="search-db"
                                    type="text"
                                    placeholder="Search by code or name..."
                                    value={searchQuery}
                                    onChange={e => {
                                        setSearchQuery(e.target.value);
                                        setShowSuggestions(true);
                                    }}
                                    onFocus={() => setShowSuggestions(true)}
                                    onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                                    className="w-full mt-1 bg-white border border-gray-200 rounded-xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500 transition-colors text-gray-900"
                                />
                            </div>

                            {showSuggestions && searchQuery && filteredSuggestions.length > 0 && (
                                <div className="absolute z-50 w-full mt-2 bg-white border border-black/10 rounded-xl overflow-hidden shadow-2xl max-h-48 overflow-y-auto">
                                    {filteredSuggestions.map((c) => (
                                        <button
                                            key={c.code}
                                            type="button"
                                            className="w-full px-4 py-2 hover:bg-black/5 cursor-pointer text-sm flex justify-between items-center text-left"
                                            onClick={() => {
                                                setNewCourse({ code: c.code, name: c.name, credits: c.credits });
                                                setSearchQuery(c.name);
                                                setShowSuggestions(false);
                                            }}
                                        >
                                            <div className="flex flex-col">
                                                <span className="font-bold text-gray-900/90 truncate max-w-[200px]">{c.name}</span>
                                                <span className="text-xs text-gray-500">{c.code}</span>
                                            </div>
                                            <span className="text-xs bg-black/5 px-2 py-0.5 rounded-md text-gray-600/60">{c.credits} CH</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="flex gap-3">
                            <div className="flex-1">
                                <label htmlFor="new-code" className="text-xs uppercase text-gray-500/50 tracking-widest font-bold pl-1">Course Code</label>
                                <input
                                    id="new-code"
                                    type="text" placeholder="e.g. CS101"
                                    value={newCourse.code} onChange={e => setNewCourse({ ...newCourse, code: e.target.value })}
                                    className="w-full mt-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:border-blue-500 transition-colors uppercase text-gray-900"
                                />
                            </div>
                            <div className="flex-1">
                                <label htmlFor="new-credits" className="text-xs uppercase text-gray-500/50 tracking-widest font-bold pl-1">Credits</label>
                                <select
                                    id="new-credits"
                                    value={newCourse.credits} onChange={e => setNewCourse({ ...newCourse, credits: Number(e.target.value) })}
                                    className="w-full mt-1 bg-white border border-[#dde3ec] rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:border-[#dc4835] focus:ring-2 focus:ring-[#dc4835]/15 transition-colors appearance-none text-gray-900"
                                >
                                    {[1, 2, 3, 4, 5, 6].map(num => (
                                        <option key={num} value={num} className="bg-white text-gray-900">{num} CH</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label htmlFor="new-name" className="text-xs uppercase text-gray-500/50 tracking-widest font-bold pl-1">Course Name</label>
                            <input
                                id="new-name"
                                type="text" placeholder="e.g. Introduction to Programming"
                                value={newCourse.name} onChange={e => setNewCourse({ ...newCourse, name: e.target.value })}
                                className="w-full mt-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-hidden focus:border-blue-500 transition-colors text-gray-900"
                            />
                        </div>

                        <button
                            onClick={handleAddCourse}
                            disabled={isSubmitting || !semesterId}
                            className="w-full mt-6 py-3 bg-[#dc4835] hover:bg-[#dc4835]/90 disabled:opacity-50 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
                        >
                            {isSubmitting ? 'Adding...' : 'Add Course'}
                            {!isSubmitting && <Plus className="w-4 h-4" />}
                        </button>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
