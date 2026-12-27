import os
import json
import yaml
from pathlib import Path
from typing import Dict, List, Any

class DatasetManager:
    """Manages AI model datasets and provides metadata for detection services."""
    
    def __init__(self, dataset_base_path='ai-model/datasets'):
        self.base_path = Path(dataset_base_path)
        self.datasets = {
            'helmet': self._load_dataset('helmet_dataset'),
            'speed': self._load_dataset('speed_dataset'),
            'triple_riding': self._load_dataset('triple_riding_dataset'),
            'vehicle': self._load_dataset('vehicle'),
            'number_plate': self._load_dataset('number_plate'),
        }
    
    def _load_dataset(self, dataset_name: str) -> Dict[str, Any]:
        """Load dataset metadata from data.yaml"""
        dataset_path = self.base_path / dataset_name
        
        if not dataset_path.exists():
            return {
                'name': dataset_name,
                'exists': False,
                'error': f'Dataset path not found: {dataset_path}'
            }
        
        try:
            data_yaml_path = dataset_path / 'data.yaml'
            
            metadata = {
                'name': dataset_name,
                'exists': True,
                'path': str(dataset_path),
                'classes': [],
                'train_samples': 0,
                'test_samples': 0,
                'valid_samples': 0,
            }
            
            # Load data.yaml if exists
            if data_yaml_path.exists():
                with open(data_yaml_path, 'r') as f:
                    yaml_data = yaml.safe_load(f)
                    if yaml_data:
                        metadata['classes'] = yaml_data.get('names', [])
                        metadata['nc'] = yaml_data.get('nc', len(metadata['classes']))
                        metadata['yaml_config'] = yaml_data
            
            # Count samples in train/test/valid splits
            for split in ['train', 'test', 'valid']:
                split_path = dataset_path / split
                if split_path.exists():
                    count = len(list(split_path.glob('images/*'))) if (split_path / 'images').exists() else 0
                    metadata[f'{split}_samples'] = count
            
            metadata['total_samples'] = (
                metadata['train_samples'] + 
                metadata['test_samples'] + 
                metadata['valid_samples']
            )
            
            return metadata
        
        except Exception as e:
            return {
                'name': dataset_name,
                'exists': True,
                'error': str(e),
                'path': str(dataset_path)
            }
    
    def get_all_datasets(self) -> Dict[str, Any]:
        """Get metadata for all datasets"""
        return {
            name: data for name, data in self.datasets.items()
        }
    
    def get_dataset(self, dataset_name: str) -> Dict[str, Any]:
        """Get specific dataset metadata"""
        return self.datasets.get(dataset_name, {})
    
    def get_dataset_summary(self) -> Dict[str, Any]:
        """Get summary statistics across all datasets"""
        total_samples = 0
        total_classes = 0
        available_datasets = []
        
        for name, data in self.datasets.items():
            if data.get('exists', False):
                available_datasets.append(name)
                total_samples += data.get('total_samples', 0)
                total_classes += data.get('nc', 0)
        
        return {
            'total_datasets': len(available_datasets),
            'available_datasets': available_datasets,
            'total_samples': total_samples,
            'total_classes': total_classes,
            'datasets_detail': self.get_all_datasets()
        }
    
    def get_class_labels(self, dataset_name: str) -> List[str]:
        """Get class labels for a specific dataset"""
        dataset = self.datasets.get(dataset_name, {})
        return dataset.get('classes', [])
    
    def get_data_yaml_path(self, dataset_name: str) -> str:
        """Get path to data.yaml for training"""
        dataset = self.datasets.get(dataset_name, {})
        if dataset.get('exists'):
            return str(Path(dataset.get('path')) / 'data.yaml')
        return None
    
    def get_train_config(self, dataset_name: str) -> Dict[str, Any]:
        """Get training configuration from dataset"""
        dataset = self.datasets.get(dataset_name, {})
        yaml_config = dataset.get('yaml_config', {})
        
        return {
            'dataset': dataset_name,
            'data_yaml': self.get_data_yaml_path(dataset_name),
            'classes': yaml_config.get('names', []),
            'num_classes': yaml_config.get('nc', 0),
            'train_samples': dataset.get('train_samples', 0),
            'val_samples': dataset.get('valid_samples', 0),
            'test_samples': dataset.get('test_samples', 0),
        }
    
    def export_dataset_info(self, output_path: str = 'dataset_info.json'):
        """Export dataset information to JSON file"""
        info = self.get_dataset_summary()
        with open(output_path, 'w') as f:
            json.dump(info, f, indent=2)
        return output_path


# Global instance
_dataset_manager = None

def get_dataset_manager() -> DatasetManager:
    """Get singleton instance of DatasetManager"""
    global _dataset_manager
    if _dataset_manager is None:
        _dataset_manager = DatasetManager()
    return _dataset_manager
