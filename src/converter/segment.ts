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

export function convertSegmentAnalysis(data: any, segmentSplittedData: string[]): SegmentAnalysis {
  // console.log("Segment splitted data:", JSON.stringify(segmentSplittedData, null, 2));
  return {
    summary: convertString(data.summary),
    concepts: Array.isArray(data.concepts) ? data.concepts.map((concept: any) => {
      const original = segmentSplittedData.find((sentence) => {
        const searchSentence = sentence.replace(/\s+/g, " ").trim();
        return searchSentence.startsWith(concept.startText) || searchSentence.endsWith(concept.endText)
      }) ?? "not found";
      return {
        id: crypto.randomUUID(),
        name: convertString(concept.name),
        description: convertString(concept.description),
        startText: convertString(concept.startText),
        endText: convertString(concept.endText),
        original: convertString(original ?? ""),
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