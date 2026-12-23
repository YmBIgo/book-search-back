import fs from "fs/promises";
import { convertToKnowledgeTree, convertToKnowledgeTreeWithoutSegmentIds, generateTreeByOperation, selectKnowledgeTree, traverseTree, type KnowledgeTree } from "./converter/tree.js";
import { openAIClient } from "./llm/openai.js";
import { summarizeConceptOriginals } from "./llm/summarize.js";
import { ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN, GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN, SELECT_KNOWLEDGE_TREE_PROMPT_EN } from "./prompt/tree.js";
import { convertSegmentAnalysis, convertSegmentAnalysisWithPrefixSuffix } from "./converter/segment.js";
import { convertOperationResult, restoreOperationNodeIds, type OperationResult } from "./converter/opeartion.js";

// Please place your seed data file in seed/ directory first

const PREFIX_LENGTH = 30;
const SUFFIX_LENGTH = 30;
const SEED_DIR = "seed";
const TREE_SELECTION_DEPTH = 2;

async function main(fileName: string, bookName: string, language: "ja" | "en" = "en") {
  const outputLanguage = language === "ja" ? "Japanese" : "English";
  // 1
  // 1797175683973
  const now = Date.now();
  const filePath = `./data/${now}`
  // const filePath = `./data/1797643515263`;
  await fs.mkdir(filePath, { recursive: true });
  const seedFilePath = `${SEED_DIR}/${fileName}`;
  const fileContent = await fs.readFile(seedFilePath, "utf-8");
  const segmenter = new Intl.Segmenter("en", {
    granularity: "sentence",
  });
  const sentences = Array.from(
    segmenter.segment(fileContent.trim()),
    ({ segment }) => segment
  );
  const thousandSplittedData = [];
  const THOUSAND = 5000;
  let currentChunk = "";
  for (const sentence of sentences){
    if (currentChunk && currentChunk.length + sentence.length > THOUSAND) {
      thousandSplittedData.push(currentChunk);
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }
  if (currentChunk) {
    thousandSplittedData.push(currentChunk);
  }
  console.log("Finished splitting data into chunks.", thousandSplittedData.length);
  // 2
  let tree: KnowledgeTree = {
    id: crypto.randomUUID(),
    name: bookName,
    description: bookName,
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
    let currentSegmentAnalysis = null;
    let currentOperationResult: OperationResult | null = null;
    const prompt1 = `## Segment
${segment}`;
    const MAX_RETRY_ON_ANALYSIS = 5;
    console.log("Start Analysis for segment index:", index);
    for (let retry = 0; retry < MAX_RETRY_ON_ANALYSIS; retry++) {
      try {
        const result = await openAIClient.getResponse(prompt1, 
          ANALYZE_CONTENT_WITH_PREFIX_SUFFIX_PROMPT_EN(bookName, PREFIX_LENGTH, SUFFIX_LENGTH, outputLanguage),
          false,
        );
        currentSegmentAnalysis = convertSegmentAnalysis(JSON.parse(result), segment);
        break;
      } catch (error) {
        if (retry === MAX_RETRY_ON_ANALYSIS - 1) {
          console.log("Failed to analyze segment after maximum retries:", index);
        }
      }
    }
    if (currentSegmentAnalysis) {
      console.log("End Analysis for segment index:", index);
      const originals = new Map(currentSegmentAnalysis.concepts.map(({ id, original }) => [id, original]));
      const summaries = await summarizeConceptOriginals(currentSegmentAnalysis.concepts, outputLanguage);
      traverseTree(tree, (node) => {
        node.conceptIds?.forEach((id, index) => {
          const original = node.conceptOriginal?.[index];
          const summary = node.conceptShort?.[index];
          if (original !== undefined) originals.set(id, original);
          if (summary !== undefined) summaries.set(id, summary);
        });
      });
      const currentSegmentSimplifiedAnalysis = convertSegmentAnalysisWithPrefixSuffix(currentSegmentAnalysis);
      const currentPreviousSegmentSimplifiedAnalysis = previousSegment ? convertSegmentAnalysisWithPrefixSuffix(previousSegment) : null;
      const fullPromptTree = convertToKnowledgeTreeWithoutSegmentIds(tree);
      const allOriginalNodeIds = new Map<string, string>();
      traverseTree(fullPromptTree, (node) => {
        const sequentialId = String(allOriginalNodeIds.size + 1);
        allOriginalNodeIds.set(sequentialId, node.id);
        node.id = sequentialId;
      });
      const selectionTree = convertToKnowledgeTreeWithoutSegmentIds(fullPromptTree, TREE_SELECTION_DEPTH);
      const selectableNodeIds = new Set<string>();
      traverseTree(selectionTree, (node) => {
        if (node.id !== selectionTree.id) selectableNodeIds.add(node.id);
      });
      const segmentContext = `## Current Segment Analysis
${JSON.stringify(currentSegmentSimplifiedAnalysis, null, 2)}
## Previous Segment Analysis
${JSON.stringify(currentPreviousSegmentSimplifiedAnalysis, null, 2)}`;
      const originalNodeIds = new Map<string, string>();
      let prompt2: string | undefined;
      const MAX_RETRY_ON_TREE_UPDATE = 10;
      console.log("Start updating knowledge tree for segment index:", index);
      for (let retry = 0; retry < MAX_RETRY_ON_TREE_UPDATE; retry++) {
        try {
          if (prompt2 === undefined) {
            let selectedNodeIds: string[] = [];
            if (selectableNodeIds.size > 0) {
              const selectionPrompt = `## Book Name
${bookName}
## Current Knowledge Tree (Depth 0-2)
${JSON.stringify(selectionTree, null, 2)}
${segmentContext}`;
              const result = await openAIClient.getResponse(selectionPrompt, SELECT_KNOWLEDGE_TREE_PROMPT_EN, false);
              const selection = JSON.parse(result);
              if (!Array.isArray(selection.selectedNodeIds) ||
                  !selection.selectedNodeIds.every((id: unknown) => typeof id === "string" && selectableNodeIds.has(id))) {
                throw new Error("Invalid knowledge tree selection");
              }
              selectedNodeIds = selection.selectedNodeIds;
            }
            const promptTree = selectKnowledgeTree(fullPromptTree, new Set(selectedNodeIds));
            traverseTree(promptTree, (node) => {
              originalNodeIds.set(node.id, allOriginalNodeIds.get(node.id)!);
            });
            console.log("Selected subtree roots:", selectedNodeIds, "Prompt tree nodes:", originalNodeIds.size, "/", allOriginalNodeIds.size);
            prompt2 = `## Book Name
${bookName}
## Current Knowledge Tree
${JSON.stringify(promptTree, null, 2)}
${segmentContext}`;
          }
          const result = await openAIClient.getResponse(prompt2, 
            GENERATE_KNOWLEDGE_TREE_PATCH_WITH_CONCEPT_PROMPT_EN(outputLanguage),
            false,
          );
          currentOperationResult = restoreOperationNodeIds(convertOperationResult(JSON.parse(result)), originalNodeIds);
          if (!currentOperationResult) {
            throw new Error("Operation result is null");
          }
          console.log("Operation result for segment index:", index);
          const nextTree = generateTreeByOperation(tree, currentOperationResult, index);
          traverseTree(nextTree, (node) => {
            if (!node.conceptIds || !node.conceptIds.length) return;
            node.conceptOriginal = node.conceptIds.map((id) => originals.get(id) ?? "not found");
            node.conceptShort = node.conceptIds.map((id) => summaries.get(id) ?? "not found");
          });
          tree = convertToKnowledgeTree(nextTree);
          break;
        } catch (error) {
          if (retry === MAX_RETRY_ON_TREE_UPDATE - 1) {
            console.log("Failed to update knowledge tree after maximum retries:", index);
            if (prompt2 === undefined) throw error;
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

const bookName = "法律をLean 4で検証するとは、何をすることなのか";
const fileName = "lean_article.txt"
// const bookName = "Build a Large Language Model From Scratch"
// const fileName = "llm.txt"

main(fileName, bookName, "ja");
