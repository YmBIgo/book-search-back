## これは何か？

一般的に、LLMのコンテキストウィンドウは100万トークンくらいと言われている。
しかし、コンテキストウィンドウ100万トークンには以下の問題がある。

1. 実際に100万トークン入れると、性能が悪化する(注意機構)
2. 100万トークンの文書だと、LLMが理解しているかより、人間が適切な問いを立てられるかが難しい

では、100万トークンの文書をLLMに読ませる時はどうすればいいか？
そこで注目したのが、 [Walking Down the Memory Maze: Beyond Context Limit through Interactive Reading](https://arxiv.org/abs/2310.05029) の論文だ。
この論文では、巨大な文書の検索を、以下の手順で行う。

1. 文書のセグメントへの細分化
2. 細分化したセグメントを要約
3. ２の要約を末端のノードとした木構造の作成
4. ３のツリーへの検索

この論文は「2が1の分割次第で要約の意味が通らなくなる」「3の要約を構造化できていない」の問題がある。

なのでここでは、上の２つの問題を解決すべく、文書の位置に基づく要約木ではなく、意味に基づく知識木を構築する。

## 解決方法

以下の手順の検索方法を提案する。
今回は「Understanding the Linux Kernel, 3rd Edition」を対象に実験を行う

上記の本のPDFのURL : https://www.cs.utexas.edu/~rossbach/cs380p/papers/ulk3.pdf

#### 型

```typescript
// segment
type Concept = {
  id: string;
  name: string;
  description: string;
  startText: string;
  endText: string;
  original: string;
};

export type SegmentAnalysis = {
  summary: string;
  concepts: Concept[];
};

// knowledge tree
export type KnowledgeTree = {
  id: string;
  name: string;
  description: string;
  segmentIds?: string[];
  conceptIds?: string[];
  conceptOriginal?: string[];
  children: KnowledgeTree[];
};
```

#### インデックス（文書を木構造の知識体系にする）

1. 文書を200以上のセグメントに分ける（章ごとではなく、5000文字以内の文章 "." で分割）
2. 最初のセグメントを選択し、状態木・直前のセグメント（null）を初期化
3. 状態木と直前のセグメント情報を文脈にして、選択されたセグメントを構造化する
   ※ 構造化したセグメントには、200以上あるセグメントのどこに属するかのセグメントIDをふる
4. 構造化できたら、状態木にマージする（更新部分のみLLMに生成させる）
5. 次のセグメントを選択し、3に戻る
6. 5が最後まで行けば、全体の大きな状態木ができる

#### 検索（クエリに対しての木構造への検索）

1. ルートノードから、どのノードがクエリに合うかをLLMに探索させる
2. 探索途中でどれも違う場合には、1つ前の選択肢から再スタートできるようなリバートを行う

#### 注意点

- 「Understanding the Linux Kernel, 3rd Edition」を章ごとで分けることは可能だが、
  一般的なLLM検索と比べるため、今回は章ごとに分けない

## 期待される効果

- 数十万トークンの文書検索において、LLMに一発検索させる方法・RAGよりもいい結果を残したい（願望）
- 質問者が質問する前から、全体の概念の木を見ることができる → 質問する前から木から質問を考えることができる
- 概念の木があれば、事前知識がなくとも、質問に答えていけば、該当の知識にたどり着ける受動的なUIも作れる
