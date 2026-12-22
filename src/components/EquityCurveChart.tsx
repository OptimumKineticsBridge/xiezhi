import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import type { EquityCurvePoint } from "../types";

type ChartViewMode = "nav" | "dd";

interface EquityCurveChartProps {
  points: EquityCurvePoint[];
  profileLabel: string;
}

interface Palette {
  bg: string;
  text: string;
  grid: string;
  border: string;
  strategy: string;
  benchmark: string;
  drawdown: string;
}

interface Readout {
  date: string;
  strategyVal: number;
  benchmarkVal: number;
  exposurePct: number;
}

function readPalette(): Palette {
  const isInk = document.documentElement.dataset.theme === "ink";
  if (isInk) {
    return {
      bg: "#191613",
      text: "#9b9384",
      grid: "rgba(236, 230, 216, 0.08)",
      border: "rgba(236, 230, 216, 0.16)",
      strategy: "#4fb890",
      benchmark: "#8a8376",
      drawdown: "#e36d5d",
    };
  }
  return {
    bg: "#fbf9f4",
    text: "#6c665c",
    grid: "rgba(20, 19, 17, 0.08)",
    border: "rgba(20, 19, 17, 0.16)",
    strategy: "#1c6b50",
    benchmark: "#8c8579",
    drawdown: "#b83b2a",
  };
}

export function EquityCurveChart({ points, profileLabel }: EquityCurveChartProps) {
  const [mode, setMode] = useState<ChartViewMode>("nav");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const strategySeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const benchmarkSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const sortedPoints = useMemo(() => {
    const byDate = new Map<string, EquityCurvePoint>();
    for (const pt of points) {
      byDate.set(pt.date, pt);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [points]);

  const pointByDate = useMemo(() => {
    const map = new Map<string, EquityCurvePoint>();
    for (const pt of sortedPoints) {
      map.set(pt.date, pt);
    }
    return map;
  }, [sortedPoints]);

  const latestPoint = sortedPoints.length > 0 ? sortedPoints[sortedPoints.length - 1] : null;
  const [hoverPoint, setHoverPoint] = useState<EquityCurvePoint | null>(null);

  const activePoint = hoverPoint ?? latestPoint;
  const readout: Readout | null = activePoint
    ? {
        date: activePoint.date,
        strategyVal: mode === "nav" ? activePoint.nav : activePoint.dd_pct,
        benchmarkVal: mode === "nav" ? activePoint.ew_nav : activePoint.ew_dd_pct,
        exposurePct: activePoint.exposure_pct,
      }
    : null;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || sortedPoints.length === 0) return;

    const palette = readPalette();
    const chart = createChart(el, {
      autoSize: true,
      height: 360,
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.text,
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      rightPriceScale: {
        borderColor: palette.border,
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      timeScale: {
        borderColor: palette.border,
        timeVisible: false,
      },
      crosshair: {
        vertLine: { color: palette.border, labelBackgroundColor: palette.bg },
        horzLine: { color: palette.border, labelBackgroundColor: palette.bg },
      },
    });

    const benchmarkSeries = chart.addSeries(LineSeries, {
      color: palette.benchmark,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      priceFormat: {
        type: "custom",
        formatter: (v: number) => (mode === "nav" ? v.toFixed(1) : `${v.toFixed(1)}%`),
      },
      lastValueVisible: true,
      priceLineVisible: false,
    });

    const strategySeries = chart.addSeries(LineSeries, {
      color: mode === "nav" ? palette.strategy : palette.drawdown,
      lineWidth: 2,
      priceFormat: {
        type: "custom",
        formatter: (v: number) => (mode === "nav" ? v.toFixed(1) : `${v.toFixed(1)}%`),
      },
      lastValueVisible: true,
      priceLineVisible: false,
    });

    const strategyData: LineData<Time>[] = sortedPoints.map((pt) => ({
      time: pt.date as Time,
      value: mode === "nav" ? pt.nav : pt.dd_pct,
    }));
    const benchmarkData: LineData<Time>[] = sortedPoints.map((pt) => ({
      time: pt.date as Time,
      value: mode === "nav" ? pt.ew_nav : pt.ew_dd_pct,
    }));

    benchmarkSeries.setData(benchmarkData);
    strategySeries.setData(strategyData);
    chart.timeScale().fitContent();

    chartRef.current = chart;
    strategySeriesRef.current = strategySeries;
    benchmarkSeriesRef.current = benchmarkSeries;

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param.time || typeof param.time !== "string") {
        setHoverPoint(null);
        return;
      }
      setHoverPoint(pointByDate.get(param.time) ?? null);
    };
    chart.subscribeCrosshairMove(handleCrosshairMove);

    const observer = new MutationObserver(() => {
      const next = readPalette();
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: next.bg },
          textColor: next.text,
        },
        grid: {
          vertLines: { color: next.grid },
          horzLines: { color: next.grid },
        },
        rightPriceScale: { borderColor: next.border },
        timeScale: { borderColor: next.border },
      });
      benchmarkSeries.applyOptions({ color: next.benchmark });
      strategySeries.applyOptions({
        color: mode === "nav" ? next.strategy : next.drawdown,
      });
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      observer.disconnect();
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.remove();
      chartRef.current = null;
      strategySeriesRef.current = null;
      benchmarkSeriesRef.current = null;
    };
  }, [sortedPoints, pointByDate, mode]);

  const handleFit = () => {
    chartRef.current?.timeScale().fitContent();
  };

  return (
    <section className="panel chart-panel" aria-label="Equity curve and drawdown chart">
      <div className="panel-head">
        <div>
          <span className="eyebrow">OOS Equity Trajectory</span>
          <h2 className="panel-title">
            {profileLabel} vs. Liquid Equal-Weight Benchmark
          </h2>
        </div>
        <div className="chart-controls">
          <div className="segmented" role="tablist" aria-label="Chart view mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "nav"}
              className={mode === "nav" ? "seg-btn active" : "seg-btn"}
              onClick={() => setMode("nav")}
            >
              Indexed NAV (100)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "dd"}
              className={mode === "dd" ? "seg-btn active" : "seg-btn"}
              onClick={() => setMode("dd")}
            >
              Drawdown %
            </button>
          </div>
          <button type="button" className="fit-btn" onClick={handleFit}>
            Fit
          </button>
        </div>
      </div>

      {readout ? (
        <div className="chart-readout">
          <span className="readout-date">{readout.date}</span>
          <span className="readout-item">
            <span className={mode === "nav" ? "swatch strategy" : "swatch drawdown"} />
            {profileLabel}:{" "}
            <strong>
              {mode === "nav"
                ? readout.strategyVal.toFixed(2)
                : `${readout.strategyVal.toFixed(2)}%`}
            </strong>
          </span>
          <span className="readout-item">
            <span className="swatch benchmark" />
            Liquid EW:{" "}
            <strong>
              {mode === "nav"
                ? readout.benchmarkVal.toFixed(2)
                : `${readout.benchmarkVal.toFixed(2)}%`}
            </strong>
          </span>
          <span className="readout-item muted">
            Equity Exposure: <strong>{readout.exposurePct.toFixed(1)}%</strong>
          </span>
        </div>
      ) : null}

      {sortedPoints.length > 0 ? (
        <div ref={containerRef} className="chart-canvas" />
      ) : (
        <div className="empty-box">No OOS equity curve points available.</div>
      )}
    </section>
  );
}
