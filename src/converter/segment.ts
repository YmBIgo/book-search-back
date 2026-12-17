import { convertString } from "../utils/values.js";

type Concept = {
  id: string;
  name: string;
  description: string;
  startText: string;
  endText: string;
  original: string;
};

type SimplifiedConcept = {
  id: string;
  name: string;
  description: string;
};

export type SegmentAnalysis = {
  summary: string;
  concepts: Concept[];
};

export type SimplifiedSegmentAnalysis = {
  summary: string;
  concepts: SimplifiedConcept[];
};

function boundaryPattern(text: string): RegExp {
  const escaped = text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped.replace(/\s+/g, "\\s+"), "g");
}

function extractOriginal(segment: string, startText: string, endText: string): string {
  if (!startText.trim() || !endText.trim()) return "not found";

  const start = boundaryPattern(startText).exec(segment);
  if (!start) return "not found";

  const endPattern = boundaryPattern(endText);
  endPattern.lastIndex = start.index;
  for (const end of segment.matchAll(endPattern)) {
    const endIndex = end.index + end[0].length;
    if (endIndex >= start.index + start[0].length) {
      return segment.slice(start.index, endIndex);
    }
  }
  return "not found";
}

export function convertSegmentAnalysis(data: any, segment: string): SegmentAnalysis {
  return {
    summary: convertString(data.summary),
    concepts: Array.isArray(data.concepts) ? data.concepts.map((concept: any) => {
      const startText = convertString(concept.startText);
      const endText = convertString(concept.endText);
      return {
        id: crypto.randomUUID(),
        name: convertString(concept.name),
        description: convertString(concept.description),
        startText,
        endText,
        original: extractOriginal(segment, startText, endText),
      }
    }) : [],
  };
}

export function convertSegmentAnalysisWithPrefixSuffix(data: any): SimplifiedSegmentAnalysis {
  return {
    summary: convertString(data.summary),
    concepts: Array.isArray(data.concepts) ? data.concepts.map((concept: any) => ({
      id: convertString(concept.id),
      name: convertString(concept.name),
      description: convertString(concept.description),
    })) : [],
  };
}
