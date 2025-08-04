import React, { useRef, useEffect, useState, useCallback } from "react";
import { VideoTemplate } from "@/types/video-template";
import { Button } from "@/components/ui/button";
import { Play, Pause, RotateCcw } from "lucide-react";

interface VideoPreviewProps {
  template: VideoTemplate;
  isPlaying: boolean;
  onPlayStateChange: (playing: boolean) => void;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  template,
  isPlaying,
  onPlayStateChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const animationFrameRef = useRef<number>();
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaUrl, setMediaUrl] = useState<string>("");
  const [audioUrl, setAudioUrl] = useState<string>("");

  const isVideo = template.backgroundMedia?.file?.type?.startsWith("video");
  const isImage = template.backgroundMedia?.file?.type?.startsWith("image");

  // Set up background media (image/video)
  useEffect(() => {
    if (template.backgroundMedia?.file) {
      const url = URL.createObjectURL(template.backgroundMedia.file);
      setMediaUrl(url);

      if (isImage) {
        const img = new Image();
        img.onload = () => {
          imageRef.current = img;
        };
        img.src = url;
      }

      return () => URL.revokeObjectURL(url);
    }
  }, [template.backgroundMedia?.file]);

  // Set up audio source only once
  useEffect(() => {
    if (template.audioTrack?.file) {
      const url = URL.createObjectURL(template.audioTrack.file);
      setAudioUrl(url);

      return () => URL.revokeObjectURL(url);
    }
  }, [template.audioTrack?.file]);

  // Play/pause logic
  useEffect(() => {
    const audio = audioRef.current;
    const video = videoRef.current;

    if (isPlaying) {
      // Play audio
      if (template.audioTrack?.file && audio) {
        audio.currentTime = currentTime;
        audio.volume = template.audioTrack.volume || 1;

        const tryPlay = async () => {
          try {
            await audio.play();
          } catch (err) {
            console.error("Audio play error", err);
          }
        };

        tryPlay();
      }

      // Play video
      if (isVideo && video) {
        video.currentTime = currentTime;
        video.play().catch(console.error);
      }
    } else {
      audio?.pause();
      video?.pause();
    }
  }, [isPlaying]);

  const drawTextElements = (ctx: CanvasRenderingContext2D) => {
    template.textElements.forEach((element) => {
      if (
        currentTime >= element.timing.startTime &&
        currentTime <= element.timing.endTime
      ) {
        const progress = Math.min(
          (currentTime - element.timing.startTime) /
            (element.animation?.duration || 1),
          1
        );

        let opacity = 1;
        let scale = 1;
        let translateY = 0;

        switch (element.animation?.type) {
          case "fade-in":
            opacity = progress;
            break;
          case "scale-in":
            scale = 0.5 + progress * 0.5;
            opacity = progress;
            break;
          case "slide-in":
            translateY = (1 - progress) * 50;
            opacity = progress;
            break;
        }

        ctx.save();
        ctx.globalAlpha = opacity;

        const x = (element.position.x / 100) * ctx.canvas.width;
        const y = (element.position.y / 100) * ctx.canvas.height + translateY;

        ctx.font = `${element.style.fontWeight} ${
          element.style.fontSize * scale
        }px ${element.style.fontFamily}`;
        ctx.fillStyle = element.style.color;
        ctx.textAlign = element.style.textAlign as CanvasTextAlign;
        ctx.textBaseline = "middle";

        if (element.style.textShadow) {
          ctx.shadowColor = "rgba(0,0,0,0.8)";
          ctx.shadowBlur = 4;
          ctx.shadowOffsetX = 2;
          ctx.shadowOffsetY = 2;
        }

        const lines = element.text.split("\n");
        const lineHeight = element.style.fontSize * scale * 1.2;

        lines.forEach((line, index) => {
          const lineY = y + (index - (lines.length - 1) / 2) * lineHeight;
          ctx.fillText(line, x, lineY);
        });

        ctx.restore();
      }
    });
  };

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (isVideo && videoRef.current) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    } else if (isImage && imageRef.current) {
      ctx.drawImage(imageRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, "#667eea");
      gradient.addColorStop(1, "#764ba2");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    drawTextElements(ctx);
  }, [currentTime, isVideo, isImage, template.textElements]);

  // Animation loop
  useEffect(() => {
    if (isPlaying) {
      const startTime = Date.now() - currentTime * 1000;

      const animate = () => {
        const elapsed = (Date.now() - startTime) / 1000;

        if (elapsed >= template.duration) {
          setCurrentTime(template.duration);
          onPlayStateChange(false);
          return;
        }

        setCurrentTime(elapsed);
        drawFrame();
        animationFrameRef.current = requestAnimationFrame(animate);
      };

      animationFrameRef.current = requestAnimationFrame(animate);
    } else {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPlaying, drawFrame]);

  const handlePlayPause = () => {
    onPlayStateChange(!isPlaying);
  };

  const handleReset = () => {
    setCurrentTime(0);
    onPlayStateChange(false);
    if (audioRef.current) audioRef.current.currentTime = 0;
    if (videoRef.current) videoRef.current.currentTime = 0;
  };

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="aspect-[9/16] bg-muted rounded-lg overflow-hidden mb-4 relative">
        <canvas
          ref={canvasRef}
          width={template.settings.width}
          height={template.settings.height}
          className="w-full h-full object-contain"
        />
        {isVideo && mediaUrl && (
          <video
            ref={videoRef}
            src={mediaUrl}
            playsInline
            style={{ display: "none" }}
            preload="auto"
            muted={!!template.audioTrack?.file}
          />
        )}
      </div>

      {template.audioTrack?.file && (
        <audio ref={audioRef} src={audioUrl} />
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handlePlayPause}>
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>
          <Button size="sm" variant="outline" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>

        <div className="text-sm text-muted-foreground">
          {formatTime(currentTime)} / {formatTime(template.duration)}
        </div>
      </div>

      <div className="mt-2 bg-secondary h-1 rounded-full overflow-hidden">
        <div
          className="bg-primary h-full transition-all duration-100"
          style={{ width: `${(currentTime / template.duration) * 100}%` }}
        />
      </div>
    </div>
  );
};
