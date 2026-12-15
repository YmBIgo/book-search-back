import fs from "fs/promises";
import { convertToKnowledgeTree, convertToKnowledgeTreeWithoutSegmentIds, generateTreeByOperation, traverseTree, type KnowledgeTree } from "./converter/tree.js";
import { openAIClient } from "./llm/openai.js";
import { ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN, GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN } from "./prompt/tree.js";
import { convertSegmentAnalysis, convertSegmentAnalysisWithPrefixSuffix } from "./converter/segment.js";
import { convertOperationResult, restoreOperationNodeIds, type OperationResult } from "./converter/opeartion.js";

// Please place your seed data file in seed/ directory first

const PREFIX_LENGTH = 30;
const SUFFIX_LENGTH = 30;
const SEED_DIR = "seed";

async function main(fileName: string, bookName: string) {
  // 1
  // 1797175683973
  const now = Date.now();
  const filePath = `./data/${now}`
  // const filePath = `./data/1797175683973`;
  await fs.mkdir(filePath, { recursive: true });
  const seedFilePath = `${SEED_DIR}/${fileName}`;
  const fileContent = await fs.readFile(seedFilePath, "utf-8");
  const normalizedContent = fileContent
    .replace(/\s+/g, " ")
    .trim();
  const segmenter = new Intl.Segmenter("en", {
    granularity: "sentence",
  });
  const sentences = Array.from(
    segmenter.segment(normalizedContent),
    ({ segment }) => segment
  );
  // const periodSplittedData = fileContent
  //   .split(".")
  //   .map((sentence) => sentence.replace(/\s+/g, " ").trim())
  //   .filter(Boolean);
  const thousandSplittedData = [];
  const THOUSAND = 5000;
  let currentChunk = "";
  for (const sentence of sentences){
    if ((currentChunk + sentence).length > THOUSAND) {
      thousandSplittedData.push(currentChunk);
      currentChunk = sentence + ".";
    } else {
      currentChunk += sentence + ".";
    }
  }
  if (currentChunk) {
    thousandSplittedData.push(currentChunk);
  }
  console.log("Finished splitting data into chunks.", thousandSplittedData.length);
  // 2
  let tree: KnowledgeTree = {
    id: crypto.randomUUID(),
    name: "Understanding the Linux Kernel, 3rd Edition",
    description: "Understanding the Linux Kernel, 3rd Edition",
    segmentIds: [],
    children: []
  }
  let previousSegment: any = null;
  // 3
  console.time("Processing segments");
  for (const index in thousandSplittedData) {
    console.log("Processing segment index:", index);
    // Process each segment here
    const segment = thousandSplittedData[index];
    if (!segment) {
      continue;
    }
    const treeFilePath = `${filePath}/tree_${index}.json`;
    try {
      await fs.access(treeFilePath);
      const treeString = await fs.readFile(treeFilePath, "utf-8");
      tree = JSON.parse(treeString);
      console.log("File already exists for segment index:", index);
      continue;
    } catch (error) {
      console.log("File does not exist for segment index:", index, "cotinue searching...");
    }
    const segmentSplittedData = segment
      .split(".")
      .filter(Boolean)
      .map((sentence) => sentence + ".");
    let currentSegmentAnalysis = null;
    let currentOperationResult: OperationResult | null = null;
    const prompt1 = `## Segment
${segment}`;
    const MAX_RETRY_ON_ANALYSIS = 5;
    console.log("Start Analysis for segment index:", index);
    for (let retry = 0; retry < MAX_RETRY_ON_ANALYSIS; retry++) {
      try {
        const result = await openAIClient.getResponse(prompt1, 
          ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN(bookName, PREFIX_LENGTH, SUFFIX_LENGTH),
          false,
        );
        currentSegmentAnalysis = convertSegmentAnalysis(JSON.parse(result), segmentSplittedData);
        break;
      } catch (error) {
        if (retry === MAX_RETRY_ON_ANALYSIS - 1) {
          console.log("Failed to analyze segment after maximum retries:", index);
        }
      }
    }
    if (currentSegmentAnalysis) {
      console.log("End Analysis for segment index:", index);
      // console.log("Current segment analysis original text:", currentSegmentAnalysis.concepts.map((concept) => concept.original));
      const currentSegmentSimplifiedAnalysis = convertSegmentAnalysisWithPrefixSuffix(currentSegmentAnalysis);
      const currentPreviousSegmentSimplifiedAnalysis = previousSegment ? convertSegmentAnalysisWithPrefixSuffix(previousSegment) : null;
      const promptTree = convertToKnowledgeTreeWithoutSegmentIds(tree);
      const originalNodeIds = new Map<string, string>();
      traverseTree(promptTree, (node) => {
        const sequentialId = String(originalNodeIds.size + 1);
        originalNodeIds.set(sequentialId, node.id);
        node.id = sequentialId;
      });
      const prompt2 = `## Book Name
${bookName}
## Current Knowledge Tree
${JSON.stringify(promptTree, null, 2)}
## Current Segment Analysis
${JSON.stringify(currentSegmentSimplifiedAnalysis, null, 2)}
## Previous Segment Analysis
${JSON.stringify(currentPreviousSegmentSimplifiedAnalysis, null, 2)}`;
      const MAX_RETRY_ON_TREE_UPDATE = 10;
      console.log("Start updating knowledge tree for segment index:", index);
      for (let retry = 0; retry < MAX_RETRY_ON_TREE_UPDATE; retry++) {
        try {
          const result = await openAIClient.getResponse(prompt2, 
            GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN,
            false,
          );
          currentOperationResult = restoreOperationNodeIds(convertOperationResult(JSON.parse(result)), originalNodeIds);
          if (!currentOperationResult) {
            throw new Error("Operation result is null");
          }
          console.log("Operation result for segment index:", index);
          let previousConceptOriginalMap = new Map<string, string>();
          traverseTree(tree, (node) => {
            if (!node.conceptIds || !node.conceptIds.length) return;
            node.conceptOriginal?.forEach((n: string, i: number) => {
              const cId = node.conceptIds?.[i] ?? crypto.randomUUID();
              if (cId && node.conceptOriginal) {
                previousConceptOriginalMap.set(cId, n);
              }
            });
          });
          const nextTree = generateTreeByOperation(tree, currentOperationResult, index);
          traverseTree(nextTree, (node) => {
            if (!node.conceptIds || !node.conceptIds.length) return;
            node.conceptOriginal = node.conceptIds.map((c: string) => {
              if (previousConceptOriginalMap.has(c)) {
                return previousConceptOriginalMap.get(c)!;
              }
            const concept = currentSegmentAnalysis.concepts
              ?.find((concept: any) => concept.id === c);
            if (!concept) {
              console.warn("Unknown concept ID:", c);
              return "not found";
            }
            return concept.original ?? "not found";            })
          });
          tree = convertToKnowledgeTree(nextTree);
          break;
        } catch (error) {
          if (retry === MAX_RETRY_ON_TREE_UPDATE - 1) {
            console.log("Failed to update knowledge tree after maximum retries:", index);
          }
        }
      }
      console.log("Finished updating knowledge tree for segment index:", index);
      await fs.writeFile(`${filePath}/tree_${index}.json`, JSON.stringify(tree, null, 2));
      previousSegment = currentSegmentAnalysis;
      console.log("Finished processing segment index:", index);
    }
  }
  console.timeEnd("Processing segments");
}

const bookName = "Understanding the Linux Kernel, 3rd Edition";
const fileName = "ulk3.txt"
// const bookName = "Build a Large Language Model From Scratch"
// const fileName = "llm.txt"

main(fileName, bookName);
