import os
import yaml
from pathlib import Path
from typing import Dict, List, Any, Tuple
from services.dataset_manager import get_dataset_manager

class DataIntegrationService:
    """
    Integrates datasets with detection models for training and inference.
    Manages data pipeline for traffic violation detection.
    """
    
    def __init__(self):
        self.dataset_manager = get_dataset_manager()
        self.models_config = {
            'helmet': {
                'dataset': 'helmet_dataset',
                'classes': ['person_with_helmet', 'person_without_helmet'],
                'model_type': 'classification',
                'use_case': 'Safety Compliance'
            },
            'vehicle': {
                'dataset': 'vehicle',
                'classes': ['car', 'truck', 'bus', 'motorcycle', 'bicycle'],
                'model_type': 'detection',
                'use_case': 'Vehicle Classification'
            },
            'speed': {
                'dataset': 'speed_dataset',
                'classes': ['normal_speed', 'high_speed'],
                'model_type': 'regression',
                'use_case': 'Speed Detection'
            },
            'triple_riding': {
                'dataset': 'triple_riding_dataset',
                'classes': ['compliant', 'triple_riding'],
                'model_type': 'classification',
                'use_case': 'Traffic Safety'
            },
            'number_plate': {
                'dataset': 'number_plate',
                'classes': ['number_plate', 'background'],
                'model_type': 'detection',
                'use_case': 'Vehicle Identification'
            }
        }
    
    def get_data_pipeline_config(self, violation_type: str) -> Dict[str, Any]:
        """
        Get data pipeline configuration for a specific violation type.
        
        Args:
            violation_type: Type of violation (helmet, speed, triple_riding, vehicle, number_plate)
        
        Returns:
            Dictionary with data pipeline configuration
        """
        model_config = self.models_config.get(violation_type)
        if not model_config:
            return {'error': f'Unknown violation type: {violation_type}'}
        
        dataset_name = model_config['dataset']
        dataset_info = self.dataset_manager.get_dataset(dataset_name)
        train_config = self.dataset_manager.get_train_config(dataset_name)
        
        return {
            'violation_type': violation_type,
            'model_type': model_config['model_type'],
            'use_case': model_config['use_case'],
            'dataset': dataset_info,
            'training_config': train_config,
            'classes': model_config['classes'],
            'data_splits': {
                'train': dataset_info.get('train_samples', 0),
                'val': dataset_info.get('valid_samples', 0),
                'test': dataset_info.get('test_samples', 0),
            }
        }
    
    def get_all_pipelines(self) -> Dict[str, Any]:
        """Get data pipeline configurations for all violation types"""
        pipelines = {}
        for violation_type in self.models_config.keys():
            pipelines[violation_type] = self.get_data_pipeline_config(violation_type)
        return pipelines
    
    def get_training_data_summary(self) -> Dict[str, Any]:
        """
        Get summary of training data available for all models.
        
        Returns:
            Dictionary with training data statistics
        """
        summary = {
            'total_violation_types': len(self.models_config),
            'violation_types': {},
            'total_training_samples': 0,
        }
        
        for violation_type, config in self.models_config.items():
            dataset_name = config['dataset']
            dataset_info = self.dataset_manager.get_dataset(dataset_name)
            
            if dataset_info.get('exists'):
                train_samples = dataset_info.get('train_samples', 0)
                summary['violation_types'][violation_type] = {
                    'dataset': dataset_name,
                    'exists': True,
                    'model_type': config['model_type'],
                    'training_samples': train_samples,
                    'classes': config['classes'],
                }
                summary['total_training_samples'] += train_samples
            else:
                summary['violation_types'][violation_type] = {
                    'dataset': dataset_name,
                    'exists': False,
                    'error': 'Dataset not found'
                }
        
        return summary
    
    def get_class_mapping(self, violation_type: str) -> Dict[int, str]:
        """
        Get class ID to label mapping for a violation type.
        
        Args:
            violation_type: Type of violation
        
        Returns:
            Dictionary mapping class IDs to labels
        """
        config = self.models_config.get(violation_type)
        if not config:
            return {}
        
        classes = config['classes']
        return {i: label for i, label in enumerate(classes)}
    
    def generate_training_script(self, violation_type: str, output_path: str = None) -> str:
        """
        Generate a training script for a specific violation type.
        
        Args:
            violation_type: Type of violation
            output_path: Path to save the training script
        
        Returns:
            Training script content
        """
        pipeline_config = self.get_data_pipeline_config(violation_type)
        data_yaml = pipeline_config.get('training_config', {}).get('data_yaml')
        
        script = f"""#!/usr/bin/env python
# Auto-generated training script for {violation_type} detection

from ultralytics import YOLO

# Load a pretrained YOLO11 model
model = YOLO('yolo11l.pt')

# Train the model
results = model.train(
    data='{data_yaml}',
    epochs=100,
    imgsz=640,
    device=0,  # GPU device ID
    patience=20,
    save=True,
    project='runs/detect',
    name='{violation_type}_training',
)

# Evaluate the model
metrics = model.val()

# Export the model
model.export(format='pt')
"""
        
        if output_path:
            with open(output_path, 'w') as f:
                f.write(script)
        
        return script
    
    def get_inference_preparation(self, violation_type: str) -> Dict[str, Any]:
        """
        Get information needed to prepare for inference with a model.
        
        Args:
            violation_type: Type of violation
        
        Returns:
            Dictionary with inference preparation details
        """
        model_config = self.models_config.get(violation_type)
        class_mapping = self.get_class_mapping(violation_type)
        
        return {
            'violation_type': violation_type,
            'model_type': model_config['model_type'],
            'use_case': model_config['use_case'],
            'class_mapping': class_mapping,
            'num_classes': len(class_mapping),
            'preprocessing': {
                'input_size': 640,
                'normalize': True,
                'mean': [0.485, 0.456, 0.406],
                'std': [0.229, 0.224, 0.225],
            },
            'postprocessing': {
                'confidence_threshold': 0.25,
                'nms_threshold': 0.45,
            }
        }


# Global instance
_data_integration_service = None

def get_data_integration_service() -> DataIntegrationService:
    """Get singleton instance of DataIntegrationService"""
    global _data_integration_service
    if _data_integration_service is None:
        _data_integration_service = DataIntegrationService()
    return _data_integration_service
