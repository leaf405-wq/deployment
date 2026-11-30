import type { ExamInfo } from "./types";

export const exams: readonly ExamInfo[] = [
  {
    id: "AZ-204",
    title: "AZ-204",
    name: "Developing Solutions for Microsoft Azure",
    summary: "面向写 Azure 应用的开发者。计算、存储、身份与密钥、监控，以及 API、事件和消息集成。",
    outline: "公开大纲版本：2026-01-14",
    note: "Microsoft Learn 标注该考试已于 2026-07-31 退役。题目仍按这一版公开技能项编写，不覆盖替代考试。",
    domains: ["容器与 App Service、Functions", "Cosmos DB 与 Blob", "身份、Key Vault、应用配置", "Application Insights、APIM、事件与消息"],
  },
  {
    id: "AI-900",
    title: "AI-900",
    name: "Microsoft Azure AI Fundamentals",
    summary: "辨别 AI 工作负载，理解机器学习、视觉、语言和生成式 AI，并能在相近的 Azure AI 服务之间做选择。",
    outline: "公开大纲版本：2025-05-02",
    note: "Microsoft Learn 标注该考试已于 2026-06-30 退役。题目按这一版公开技能项编写，包含生成式 AI 与 Azure AI Foundry。",
    domains: ["工作负载与负责任的 AI", "机器学习与 Azure Machine Learning", "计算机视觉与人脸", "语言、语音与生成式 AI"],
  },
  {
    id: "DP-900",
    title: "DP-900",
    name: "Microsoft Azure Data Fundamentals",
    summary: "区分数据形态和工作负载，在 Azure SQL、非关系型存储、Cosmos DB、分析和 Power BI 之间做选型。",
    outline: "公开大纲版本：2026-07-21",
    note: "题目按 Microsoft Learn 该版公开技能项编写，覆盖关系型数据、非关系型数据和数据分析工作负载。",
    domains: ["结构化、半结构化与非结构化", "Azure SQL 家族与开源数据库", "Blob、Files、Table 与 Cosmos DB", "Fabric、Databricks、实时分析与 Power BI"],
  },
];
