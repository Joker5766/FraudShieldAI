import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const apiKey = process.env.GEMINI_API_KEY;
const geminiModelId = process.env.GEMINI_MODEL || 'gemini-flash-latest';

function buildMlFallbackStory(
  mlInput: { type: string; amount: number },
  mlPrediction: {
    prediction: number;
    fraud_score: number;
    risk_level: string;
    decision: string;
    model: string;
  },
  reason?: string
): string[] {
  const prefix = reason
    ? `[FACTUAL FALLBACK — GEMINI UNAVAILABLE: ${reason}]`
    : `[FACTUAL FALLBACK — GEMINI API KEY NOT CONFIGURED]`;

  return [
    prefix,
    `Model: ${mlPrediction.model} | Inputs: type=${mlInput.type}, amount=$${mlInput.amount.toLocaleString()}.`,
    `Model risk score: ${mlPrediction.fraud_score.toFixed(4)} (${(mlPrediction.fraud_score * 100).toFixed(1)}%), binary class=${mlPrediction.prediction}, risk level=${mlPrediction.risk_level}.`,
    `Threshold decision: ${mlPrediction.decision} (demonstration policy: <0.30 ALLOW, 0.30-0.69 REVIEW, >=0.70 BLOCK).`,
  ];
}

export async function POST(req: Request) {
  try {
    const data = await req.json();

    // ML Prediction Mode explanation branch
    if (data?.mode === 'ML_PREDICTION') {
      const { mlInput, mlPrediction } = data;
      if (!mlInput || !mlPrediction) {
        return NextResponse.json(
          { error: 'Missing mlInput or mlPrediction payload.' },
          { status: 400 }
        );
      }

      if (!apiKey) {
        return NextResponse.json({
          story: buildMlFallbackStory(mlInput, mlPrediction),
          explanationSource: 'fallback',
        });
      }

      try {
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: geminiModelId });

        const prompt = `You are explaining the output of a Logistic Regression fraud detection model trained on the synthetic PaySim dataset.
Explain the supplied model result in clear, factual, non-speculative language for a developer or analyst.

Supplied inputs (the ONLY features used by the model):
- Transaction Type: ${mlInput.type}
- Transaction Amount: $${mlInput.amount}

Supplied ML model output (DO NOT change, override, or invent any score or decision):
- Model: ${mlPrediction.model}
- Binary Prediction: ${mlPrediction.prediction} (1 = Fraud, 0 = Legitimate)
- Model Risk Score (uncalibrated): ${mlPrediction.fraud_score}
- Risk Level: ${mlPrediction.risk_level}
- Application Threshold Decision: ${mlPrediction.decision}

STRICT RULES:
- Do NOT invent feature importance weights, hidden signals, location, device, or account history (those features are not in the model).
- Do NOT override or recalculate the score or decision.
- Mention that the score is an uncalibrated risk score from a class-balanced Logistic Regression model and that the decision comes from illustrative thresholds (<0.30 ALLOW, 0.30-0.69 REVIEW, >=0.70 BLOCK).
- Output exactly 4 concise lines separated by newlines, without markdown bullets (* or -).`;

        const result = await model.generateContent(prompt);
        const text = result.response.text();
        const storyLines = text
          .split('\n')
          .map((line) => line.replace(/^[-*•]\s*/, '').trim())
          .filter((line) => line.length > 0);

        if (storyLines.length === 0) {
          return NextResponse.json({
            story: buildMlFallbackStory(mlInput, mlPrediction, 'Empty response'),
            explanationSource: 'fallback',
          });
        }

        return NextResponse.json({
          story: storyLines.slice(0, 5),
          explanationSource: 'gemini',
        });
      } catch (err: any) {
        const reason = (err?.message || 'Request failed').slice(0, 140);
        return NextResponse.json({
          story: buildMlFallbackStory(mlInput, mlPrediction, reason),
          explanationSource: 'fallback',
        });
      }
    }

    // Existing Rule-Based Mode explanation branch (preserved)
    const { scenario, decision, score } = data;

    if (!apiKey) {
      return NextResponse.json({
        story: [
          `[OFFLINE HEURISTIC ANALYSIS] System evaluating payload.`,
          `Amount: $${scenario.amount} | Location: ${scenario.location}`,
          `Calculated Risk Score anomaly matches threshold: ${score}/100.`,
          `Final Execution Directive: ${decision}.`,
        ],
        explanationSource: 'fallback',
      });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: geminiModelId });

    const prompt = `You are 'FraudShield', an enterprise neural network. 
    Analyze this transaction and provide a 4-bullet-point chronological narrative of your thought process leading up to your conclusion.
    The absolute final decision made by the system is: ${decision}.

    Transaction telemetry:
    - User/Sender: ${scenario.sender}
    - Calculated Risk/Anomaly Score: ${score}/100 (where 100 is maximum fraud risk)
    - Amount: $${scenario.amount}
    - Geolocation: ${scenario.location}
    - Device Signature: ${scenario.device}
    
    INSTRUCTIONS:
    - Make the tone highly technical, cinematic, cold, and analytical.
    - Start the first line with exactly one of these tags depending on the severity: [CRITICAL_THREAT], [ANOMALY_DETECTED], or [SAFE_PACKET].
    - Maximum 20 words per line. 
    - Output MUST be exactly 4 lines separated by newlines. DO NOT use markdown list formatting like * or -.`;

    const result = await model.generateContent(prompt);
    const text = result.response.text();

    const storyLines = text
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter((line) => line.length > 0);

    return NextResponse.json({
      story: storyLines.slice(0, 5),
      explanationSource: 'gemini',
    });
  } catch (error: any) {
    console.error('LLM Generation Error:', error);
    const errorMsg = error?.message || 'Unknown error';
    return NextResponse.json({
      story: [
        '[SYSTEM ERROR] External neural link severed.',
        `Error Detail: ${errorMsg.slice(0, 50)}${errorMsg.length > 50 ? '...' : ''}`,
        'Falling back to local heuristic routing...',
      ],
      explanationSource: 'fallback',
    });
  }
}
